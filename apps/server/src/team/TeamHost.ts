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
  TeamGitError,
  teamPersonId,
  teamView,
  withTeamLog,
  type TeamPerson,
  type TeamRepo,
} from "@adcode/team";

const empty = { exists: false, joined: false, people: [], feed: [], branch: "" } as const;
const personCache = new Map<string, TeamPerson | null>();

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

/**
 * Read, join, leave or leave a note for the project's team.
 *
 * Every call reads the team branch from GitHub first and answers from what it holds, so there
 * is no state to keep in step; a save writes only this person's own file.
 */
export async function teamAction(input: ProjectTeamInput): Promise<ProjectTeamResult> {
  const remote = await githubRemote(input.cwd);
  if (remote.kind !== "ready") {
    return { status: "not-github", message: remote.message, ...empty };
  }

  const name = await gitText(input.cwd, ["config", "user.name"]);
  const email = await gitText(input.cwd, ["config", "user.email"]);
  if (name === null || name === "" || email === null || email === "") {
    return {
      status: "no-identity",
      message: "Git does not know your name and email, so teammates would see no name for you.",
      repository: remote.repository,
      ...empty,
    };
  }

  const repo: TeamRepo = { exec: nodeGitExec, root: input.cwd, remote: remote.name };
  const me = { id: teamPersonId(name, email), name };
  const branch = (await gitText(input.cwd, ["symbolic-ref", "--quiet", "--short", "HEAD"])) ?? "";

  try {
    const read = async () => {
      const fetched = await fetchTeam(repo);
      const head = fetched.kind === "none" ? null : fetched.head;
      const contents =
        head === null ? { config: null, people: [] } : await readTeam(repo, head, personCache);
      return { fetched, contents, exists: head !== null };
    };

    let state = await read();
    if (state.fetched.kind === "offline" && input.action !== "status") {
      return fail(remote.repository, `GitHub could not be reached: ${state.fetched.message}`);
    }
    const joinedNow = () => state.contents.people.some((person) => person.id === me.id);
    const now = Date.now();

    if (input.action === "join" && !joinedNow()) {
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
      state = await read();
    } else if (input.action === "leave" && joinedNow()) {
      await saveTeam(repo, { person: { remove: me.id }, message: `${me.name} left the team` });
      state = await read();
    } else if (input.action === "note") {
      const text = (input.text ?? "").trim();
      const mine = state.contents.people.find((person) => person.id === me.id);
      if (mine === undefined) return fail(remote.repository, "Join the team before leaving notes.");
      if (text === "") return fail(remote.repository, "Write the note first.");
      const to =
        input.to !== undefined &&
        isTeamPersonId(input.to) &&
        state.contents.people.some((person) => person.id === input.to)
          ? input.to
          : undefined;
      await saveTeam(repo, {
        person: withTeamLog(mine, { kind: "note", text, ...(to === undefined ? {} : { to }) }, now),
        message: `${me.name}: note`,
      });
      state = await read();
    }

    let sync: ProjectTeamResult["sync"];
    if (input.action === "sync") {
      const done = await shareCode(
        { exec: nodeGitExec, root: input.cwd, remote: remote.name },
        `Team changes from ${me.name}`,
      );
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
      repository: remote.repository,
      exists: state.exists,
      joined: joinedNow(),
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
    if (error instanceof TeamGitError) return fail(remote.repository, error.message);
    throw error;
  }
}

function fail(repository: string, message: string): ProjectTeamResult {
  return { status: "failed", message, repository, ...empty };
}
