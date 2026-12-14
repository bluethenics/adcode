// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date -- Plain Node: runs git and the clock for the team status; no Effect needed.
import * as NodeCrypto from "node:crypto";

import type { ProjectTeamInput, ProjectTeamResult } from "@t3tools/contracts";
import {
  githubRepositoryName,
  isTeamPersonId,
  newTeamPerson,
  nodeGitExec,
  readTeam,
  shareCode,
  saveTeam,
  fetchTeam,
  TEAM_WORKING_STALE_MS,
  TeamGitError,
  teamPersonId,
  teamView,
  withTeamActivity,
  withTeamLog,
  type TeamPerson,
  type TeamRepo,
} from "@adcode/team";

import {
  recordTeam,
  teamProblemCode,
  teamProblems,
  type TeamOperation,
  type TeamOutcome,
} from "./TeamTelemetry.ts";

const empty = { exists: false, joined: false, people: [], feed: [], branch: "" } as const;
const personCache = new Map<string, TeamPerson | null>();
/** Looking at Team tells teammates you are here, at most this often. */
export const TEAM_SEEN_REFRESH_MS = 5 * 60_000;

async function gitText(cwd: string, args: readonly string[]): Promise<string | null> {
  const result = await nodeGitExec.run(args, { cwd });
  return result.code === 0 ? result.stdout.trim() : null;
}

/** The github.com remote a team would use: `origin` when it is one, else the first that is. */
async function githubRemote(
  cwd: string,
): Promise<
  | { readonly kind: "ready"; readonly name: string; readonly repository: string }
  | { readonly kind: "no-repo" | "no-git"; readonly message: string }
  | { readonly kind: "no-github"; readonly message: string }
> {
  const result = await nodeGitExec.run(["config", "--get-regexp", "^remote\\..*\\.url$"], { cwd });
  const noRemotes = result.code === 1 && result.stderr.trim() === "";
  if (result.code !== 0 && !noRemotes) {
    const text = result.stderr.toLowerCase();
    if (text.includes("not a git repository")) {
      return { kind: "no-repo", message: "This folder is not a git repository yet." };
    }
    if (text.includes("enoent") || text.includes("not found") || text.includes("spawn")) {
      return { kind: "no-git", message: "Git is not installed, and Team needs it." };
    }
    return { kind: "no-repo", message: "Git could not read this folder." };
  }
  const remotes = result.stdout
    .split("\n")
    .map((line) => /^remote\.(.+)\.url\s+(.+)$/.exec(line.trim()))
    .filter((match): match is RegExpExecArray => match !== null)
    .map((match) => ({ name: match[1] ?? "", url: match[2] ?? "" }));
  const github = remotes
    .map((remote) => ({ ...remote, repository: githubRepositoryName(remote.url) }))
    .filter((remote) => remote.repository !== null);
  const chosen = github.find((remote) => remote.name === "origin") ?? github[0];
  if (chosen?.repository != null) {
    return { kind: "ready", name: chosen.name, repository: chosen.repository };
  }
  return {
    kind: "no-github",
    message:
      remotes.length === 0
        ? "This folder is not connected to GitHub yet. Add a github.com remote, then open Team again."
        : "This folder pushes somewhere other than github.com. Team works with GitHub repositories.",
  };
}

type TeamContext =
  | {
      readonly kind: "ready";
      readonly repository: string;
      readonly repo: TeamRepo;
      readonly me: { readonly id: string; readonly name: string };
      readonly branch: string;
    }
  | { readonly kind: "not-github" | "no-identity"; readonly message: string; repository?: string };

/** Where this folder's team lives and who this person is in it, read from git. */
async function teamContext(cwd: string): Promise<TeamContext> {
  const remote = await githubRemote(cwd);
  if (remote.kind !== "ready") return { kind: "not-github", message: remote.message };
  const name = await gitText(cwd, ["config", "user.name"]);
  const email = await gitText(cwd, ["config", "user.email"]);
  if (name === null || name === "" || email === null || email === "") {
    return {
      kind: "no-identity",
      message: "Git does not know your name and email, so teammates would see no name for you.",
      repository: remote.repository,
    };
  }
  return {
    kind: "ready",
    repository: remote.repository,
    repo: { exec: nodeGitExec, root: cwd, remote: remote.name },
    me: { id: teamPersonId(name, email), name },
    branch: (await gitText(cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"])) ?? "",
  };
}

async function readState(repo: TeamRepo) {
  const fetched = await fetchTeam(repo);
  const head = fetched.kind === "none" ? null : fetched.head;
  const contents =
    head === null ? { config: null, people: [] } : await readTeam(repo, head, personCache);
  return { fetched, contents, exists: head !== null };
}

// Only the agent can refresh its own heartbeat. Visiting Team must not revive a stopped turn.
function hasRecentWork(person: TeamPerson, now: number): boolean {
  return person.working && now - person.at < TEAM_WORKING_STALE_MS;
}

function seenPerson(person: TeamPerson, branch: string, now: number): TeamPerson {
  return hasRecentWork(person, now) ? person : withTeamActivity(person, [], branch, now);
}

async function runTeamAction(input: ProjectTeamInput): Promise<ProjectTeamResult> {
  const context = await teamContext(input.cwd);
  if (context.kind !== "ready") {
    return {
      status: context.kind,
      message: context.message,
      ...(context.repository === undefined ? {} : { repository: context.repository }),
      ...empty,
    };
  }
  const { repo, me, branch, repository } = context;
  if (input.expectedRepository !== undefined && input.expectedRepository !== repository) {
    return fail(repository, "The repository changed. Refresh Team and check the project again.");
  }

  try {
    let state = await readState(repo);
    if (state.fetched.kind === "offline" && input.action !== "status") {
      return fail(repository, `GitHub could not be reached: ${state.fetched.message}`);
    }
    const mineNow = () => state.contents.people.find((person) => person.id === me.id);
    const now = Date.now();

    if (input.action === "join" && mineNow() === undefined) {
      await saveTeam(repo, {
        person: newTeamPerson(me.id, me.name, branch, now),
        ...(state.exists
          ? {}
          : {
              config: {
                format: 1 as const,
                createdAt: now,
                createdBy: me.name,
                bell: NodeCrypto.randomBytes(16).toString("hex"),
              },
            }),
        message: `${me.name} ${state.exists ? "joined" : "started"} the team`,
      });
      state = await readState(repo);
    } else if (input.action === "leave" && mineNow() !== undefined) {
      await saveTeam(repo, { person: { remove: me.id }, message: `${me.name} left the team` });
      state = await readState(repo);
    } else if (input.action === "note") {
      const text = (input.text ?? "").trim();
      const mine = mineNow();
      if (mine === undefined) return fail(repository, "Join the team before leaving notes.");
      if (text === "") return fail(repository, "Write the note first.");
      const { to } = input;
      if (
        to !== undefined &&
        (!isTeamPersonId(to) || !state.contents.people.some((person) => person.id === to))
      ) {
        return fail(repository, "This teammate is no longer available. Choose a recipient again.");
      }
      await saveTeam(repo, {
        person: {
          id: mine.id,
          update: (current) =>
            withTeamLog(
              seenPerson(current, branch, now),
              { kind: "note", text, ...(to === undefined ? {} : { to }) },
              now,
            ),
        },
        message: `${me.name}: note`,
      });
      state = await readState(repo);
    } else if (input.action === "status" && input.seen === true && state.fetched.kind === "team") {
      // Someone looking at Team is here; a failed refresh must not hide the team from them.
      const mine = mineNow();
      if (mine !== undefined && now - mine.at > TEAM_SEEN_REFRESH_MS && !hasRecentWork(mine, now)) {
        const saved = await saveTeam(repo, {
          person: { id: mine.id, update: (current) => seenPerson(current, branch, now) },
          message: `${me.name} is here`,
        }).then(
          () => true,
          (error: unknown) => {
            const message = error instanceof Error ? error.message : String(error);
            recordTeam({
              op: "status",
              outcome: "failed",
              root: input.cwd,
              ms: 0,
              code: teamProblemCode(message),
              message,
            });
            return false;
          },
        );
        if (saved) state = await readState(repo);
      }
    }

    let sync: ProjectTeamResult["sync"];
    if (input.action === "sync") {
      const done = await shareCode(repo, `Team changes from ${me.name}`, input.expectedBranch);
      sync = {
        kind: done.kind,
        branch: done.kind === "blocked" ? branch : done.branch,
        pulled: done.kind === "done" ? done.pulled : 0,
        pushed: done.kind === "done" ? done.pushed : 0,
        left: done.kind === "done" ? [...done.left] : [],
        files: done.kind === "conflict" ? [...done.files] : [],
        message: done.kind === "blocked" ? done.message : "",
      };
    }

    const seen = teamView(state.contents.people, me.id, Date.now());
    return {
      status: "team",
      repository,
      exists: state.exists,
      joined: mineNow() !== undefined,
      me,
      people: seen.people.map((person) => ({ ...person, files: [...person.files] })),
      feed: seen.feed.map(({ toName, ...item }) => ({
        ...item,
        files: [...item.files],
        ...(toName === undefined ? {} : { toName }),
      })),
      branch,
      ...(sync === undefined ? {} : { sync }),
      ...(state.fetched.kind === "offline"
        ? {
            warning: `GitHub could not be reached, so this is the team as last seen. (${state.fetched.message})`,
          }
        : {}),
    };
  } catch (error) {
    if (error instanceof TeamGitError) return fail(repository, error.message);
    throw error;
  }
}

function outcomeOf(result: ProjectTeamResult): { outcome: TeamOutcome; message?: string } {
  if (result.status === "failed") return { outcome: "failed", message: result.message ?? "" };
  if (result.status !== "team") return { outcome: "skipped", message: result.message ?? "" };
  if (result.sync?.kind === "conflict") return { outcome: "conflict", message: "same lines" };
  if (result.sync?.kind === "blocked") return { outcome: "blocked", message: result.sync.message };
  if (result.warning !== undefined) return { outcome: "offline", message: result.warning };
  return { outcome: "ok" };
}

/**
 * Read, join, leave, leave a note for or sync with the project's team.
 *
 * Every call reads the team branch from GitHub first and answers from what it holds, so there
 * is no state to keep in step; a save writes only this person's own file. Each call is noted
 * in the team log, and the answer carries this project's recent problems.
 */
export async function teamAction(
  input: ProjectTeamInput,
  op: TeamOperation = input.action,
): Promise<ProjectTeamResult> {
  const started = Date.now();
  try {
    const result = await runTeamAction(input);
    const { outcome, message } = outcomeOf(result);
    recordTeam({
      op,
      outcome,
      root: input.cwd,
      ms: Date.now() - started,
      ...(message === undefined
        ? {}
        : { code: outcome === "skipped" ? result.status : teamProblemCode(message), message }),
    });
    const problems = teamProblems(input.cwd);
    return problems.length === 0 ? result : { ...result, problems };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    recordTeam({
      op,
      outcome: "failed",
      root: input.cwd,
      ms: Date.now() - started,
      code: "crash",
      message,
    });
    throw error;
  }
}

/**
 * Rewrites this person's own file when they are on the folder's team; does nothing otherwise.
 * `change` gets their file as GitHub holds it and returns the new one. Throws `TeamGitError`
 * when GitHub refuses; says "skipped" when there is no team to write to.
 */
export async function updateMyTeamFile(
  cwd: string,
  change: (mine: TeamPerson, branch: string) => TeamPerson,
  message: (name: string) => string,
): Promise<"saved" | "skipped"> {
  const context = await teamContext(cwd);
  if (context.kind !== "ready") return "skipped";
  const state = await readState(context.repo);
  if (state.fetched.kind === "offline") {
    throw new TeamGitError(`GitHub could not be reached: ${state.fetched.message}`);
  }
  const mine = state.contents.people.find((person) => person.id === context.me.id);
  if (mine === undefined) return "skipped";
  await saveTeam(context.repo, {
    person: { id: mine.id, update: (current) => change(current, context.branch) },
    message: message(context.me.name),
  });
  return "saved";
}

function fail(repository: string, message: string): ProjectTeamResult {
  return { status: "failed", message, repository, ...empty };
}
