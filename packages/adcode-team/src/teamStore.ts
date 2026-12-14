/**
 * The team branch, read and written with git plumbing only: nothing touches the checkout.
 * Each person writes one file; a refused push is retried on the new head, so nothing merges.
 * A long branch is folded to one commit with a lease that fails if anyone pushed meanwhile.
 */
import type { GitExec } from "./gitExec.ts";
import {
  TEAM_BRANCH,
  TEAM_BRANCH_README,
  isTeamPersonId,
  parseTeamConfig,
  parseTeamPerson,
  serializeTeamConfig,
  serializeTeamPerson,
  type TeamConfig,
  type TeamPerson,
} from "./teamOnGitHub.ts";

export interface TeamRepo {
  readonly exec: GitExec;
  /** The project's folder. */
  readonly root: string;
  /** The remote that points at GitHub, usually `origin`. */
  readonly remote: string;
}

export type TeamFetch =
  | { readonly kind: "team"; readonly head: string }
  | { readonly kind: "none" }
  /** GitHub could not be reached: the last copy fetched, if there is one. */
  | { readonly kind: "offline"; readonly head: string | null; readonly message: string };

export interface TeamContents {
  readonly config: TeamConfig | null;
  readonly people: readonly TeamPerson[];
}

/** Commits on the branch before the next save folds it back to one. */
export const TEAM_COMPACT_AFTER = 300;
const PEOPLE_LIMIT = 100;
const SAVE_ATTEMPTS = 4;

// oxlint-disable effecttsgo/extends-native-error -- Thrown and caught inside this module; callers read .message.
export class TeamGitError extends Error {}

const remoteRef = (repo: TeamRepo): string => `refs/remotes/${repo.remote}/${TEAM_BRANCH}`;

function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.replace(/^(fatal|error|remote):\s*/i, "").trim())
      .find((line) => line.length > 0) ?? ""
  );
}

async function git(
  repo: TeamRepo,
  args: readonly string[],
  input?: string,
): Promise<{ readonly ok: boolean; readonly out: string; readonly err: string }> {
  const result = await repo.exec.run(
    args,
    input === undefined ? { cwd: repo.root } : { cwd: repo.root, input },
  );
  return { ok: result.code === 0, out: result.stdout, err: result.stderr || result.stdout };
}

async function must(repo: TeamRepo, args: readonly string[], input?: string): Promise<string> {
  const result = await git(repo, args, input);
  if (!result.ok) throw new TeamGitError(firstLine(result.err) || `git ${args[0] ?? ""} failed`);
  return result.out.trim();
}

/** The commit the branch is at in this copy, or null. */
async function localHead(repo: TeamRepo): Promise<string | null> {
  const result = await git(repo, [
    "rev-parse",
    "--verify",
    "--quiet",
    `${remoteRef(repo)}^{commit}`,
  ]);
  const head = result.out.trim();
  return result.ok && /^[a-f0-9]{40,64}$/.test(head) ? head : null;
}

/** Brings the team branch from GitHub. "none" means this repository has no team. */
export async function fetchTeam(repo: TeamRepo): Promise<TeamFetch> {
  const fetched = await git(repo, [
    "fetch",
    "--no-tags",
    "--quiet",
    repo.remote,
    `+refs/heads/${TEAM_BRANCH}:${remoteRef(repo)}`,
  ]);
  if (fetched.ok) {
    const head = await localHead(repo);
    return head === null ? { kind: "none" } : { kind: "team", head };
  }
  if (/couldn't find remote ref|no such ref|not our ref/i.test(fetched.err)) {
    // The team ended on GitHub (its branch was deleted): forget the copy here too.
    await git(repo, ["update-ref", "-d", remoteRef(repo)]);
    return { kind: "none" };
  }
  return {
    kind: "offline",
    head: await localHead(repo),
    message: firstLine(fetched.err) || "GitHub could not be reached.",
  };
}

interface TreeEntry {
  readonly mode: string;
  readonly type: string;
  readonly sha: string;
  readonly name: string;
}

/** `ls-tree -z` output, one entry per NUL-terminated record. */
export function parseLsTree(output: string): TreeEntry[] {
  const entries: TreeEntry[] = [];
  for (const record of output.split("\0")) {
    const match = /^(\d{6}) (\w+) ([a-f0-9]{40,64})\t(.+)$/s.exec(record);
    if (match !== null)
      entries.push({ mode: match[1]!, type: match[2]!, sha: match[3]!, name: match[4]! });
  }
  return entries;
}

function mktreeInput(entries: readonly TreeEntry[]): string {
  return entries
    .map((entry) => `${entry.mode} ${entry.type} ${entry.sha}\t${entry.name}\0`)
    .join("");
}

function upsert(entries: readonly TreeEntry[], entry: TreeEntry): TreeEntry[] {
  return [...entries.filter((one) => one.name !== entry.name), entry];
}

/** Everyone's files, and the team's settings, at one commit of the branch. */
export async function readTeam(
  repo: TeamRepo,
  head: string,
  cache: Map<string, TeamPerson | null> = new Map(),
): Promise<TeamContents> {
  const entries = parseLsTree(await must(repo, ["ls-tree", "-r", "-z", "--full-tree", head]));
  let config: TeamConfig | null = null;
  const people: TeamPerson[] = [];
  for (const entry of entries) {
    if (entry.type !== "blob") continue;
    if (entry.name === "team.json") {
      config = parseTeamConfig(await must(repo, ["cat-file", "blob", entry.sha]));
      continue;
    }
    const id = /^people\/(.+)\.json$/.exec(entry.name)?.[1];
    if (id === undefined || !isTeamPersonId(id) || people.length >= PEOPLE_LIMIT) continue;
    // Keyed by name and content: a copy of one person's file under another's name is not them.
    const key = `${id}:${entry.sha}`;
    let person = cache.get(key);
    if (person === undefined) {
      person = parseTeamPerson(await must(repo, ["cat-file", "blob", entry.sha]), id);
      cache.set(key, person);
    }
    if (person !== null) people.push(person);
  }
  return { config, people };
}

export interface TeamSave {
  /** A new member, a change reapplied to the current file on each retry, or a departure. */
  readonly person:
    | TeamPerson
    | { readonly id: string; readonly update: (current: TeamPerson) => TeamPerson }
    | { readonly remove: string };
  /** Starting the team: its settings, written only if the branch has none yet. */
  readonly config?: TeamConfig;
  readonly message: string;
}

/** Writes one person's file to the team branch on GitHub; returns the new head. */
export async function saveTeam(
  repo: TeamRepo,
  save: TeamSave,
  compactAfter: number = TEAM_COMPACT_AFTER,
): Promise<string> {
  const message = save.message.replace(/[\u0000-\u001f]/g, " ").slice(0, 200) || "Team status";
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const fetched = await fetchTeam(repo);
    if (fetched.kind === "offline")
      throw new TeamGitError(`GitHub could not be reached: ${fetched.message}`);
    const parent = fetched.kind === "team" ? fetched.head : null;
    if (parent === null && save.config === undefined)
      throw new TeamGitError(
        "This project's team has ended - its adcode-team branch is gone from GitHub. Start the team again from Team.",
      );

    const rootEntries =
      parent === null
        ? []
        : parseLsTree(await must(repo, ["ls-tree", "-z", "--full-tree", parent]));
    const peopleEntry = rootEntries.find(
      (entry) => entry.name === "people" && entry.type === "tree",
    );
    let peopleEntries =
      peopleEntry === undefined
        ? []
        : parseLsTree(await must(repo, ["ls-tree", "-z", "--full-tree", peopleEntry.sha]));
    if ("remove" in save.person) {
      const gone = `${save.person.remove}.json`;
      peopleEntries = peopleEntries.filter((entry) => entry.name !== gone);
    } else {
      const name = `${save.person.id}.json`;
      let person = save.person;
      if ("update" in person) {
        const entry = peopleEntries.find((one) => one.name === name && one.type === "blob");
        const current =
          entry && parseTeamPerson(await must(repo, ["cat-file", "blob", entry.sha]), person.id);
        if (!current) throw new TeamGitError("Join the team before sharing updates.");
        person = person.update(current);
      }
      const blob = await must(repo, ["hash-object", "-w", "--stdin"], serializeTeamPerson(person));
      peopleEntries = upsert(peopleEntries, {
        mode: "100644",
        type: "blob",
        sha: blob,
        name,
      });
    }
    let entries: TreeEntry[] = rootEntries.filter((entry) => entry.name !== "people");
    if (peopleEntries.length > 0) {
      entries.push({
        mode: "040000",
        type: "tree",
        sha: await must(repo, ["mktree", "-z"], mktreeInput(peopleEntries)),
        name: "people",
      });
    }
    if (save.config !== undefined && !entries.some((entry) => entry.name === "team.json")) {
      entries = upsert(entries, {
        mode: "100644",
        type: "blob",
        sha: await must(repo, ["hash-object", "-w", "--stdin"], serializeTeamConfig(save.config)),
        name: "team.json",
      });
      if (!entries.some((entry) => entry.name === "README.md")) {
        entries = upsert(entries, {
          mode: "100644",
          type: "blob",
          sha: await must(repo, ["hash-object", "-w", "--stdin"], TEAM_BRANCH_README),
          name: "README.md",
        });
      }
    }
    const tree = await must(repo, ["mktree", "-z"], mktreeInput(entries));
    const length = parent === null ? 0 : Number(await must(repo, ["rev-list", "--count", parent]));
    const fold = parent !== null && length >= compactAfter;
    const commit = await must(repo, [
      "commit-tree",
      tree,
      ...(parent === null || fold ? [] : ["-p", parent]),
      "-m",
      message,
    ]);
    /*
     * --no-verify: this push carries ADCode's status files on their own branch, not code. A
     * project's pre-push hook is written for its code - a test run on every status change
     * would make the person wait minutes to say what they are working on.
     */
    const pushed = await git(repo, [
      "push",
      "--no-verify",
      "--quiet",
      ...(fold ? [`--force-with-lease=refs/heads/${TEAM_BRANCH}:${parent}`] : []),
      repo.remote,
      `${commit}:refs/heads/${TEAM_BRANCH}`,
    ]);
    if (pushed.ok) {
      await git(repo, ["update-ref", remoteRef(repo), commit]);
      return commit;
    }
    // A teammate saved first: go again on top of theirs.
    if (
      /\[rejected\]|non-fast-forward|fetch first|stale info|cannot lock ref|failed to update ref/i.test(
        pushed.err,
      )
    )
      continue;
    throw new TeamGitError(pushHelp(pushed.err));
  }
  throw new TeamGitError("Teammates kept saving at the same moment. Try again in a few seconds.");
}

/** Git's push refusal, as something a person can act on. */
export function pushHelp(stderr: string): string {
  if (
    /permission .* denied|403|not allowed to push|authentication failed|could not read username|terminal prompts disabled/i.test(
      stderr,
    )
  ) {
    return "GitHub refused the push: you need write access to this repository. Ask its owner to add you on GitHub (Settings > Collaborators), and make sure Git is signed in to GitHub - pushing once from Source Control signs it in.";
  }
  if (/protected branch|GH006|rule violations|ruleset/i.test(stderr)) {
    return `GitHub's branch rules refused the ${TEAM_BRANCH} branch. In the repository's Settings > Rules, let collaborators push to ${TEAM_BRANCH}.`;
  }
  return firstLine(stderr) || "The push to GitHub failed.";
}
