/**
 * Team on GitHub for the web version (2 Dec 2026): the team service's git work, done through
 * GitHub's API instead of the git program the web does not have.
 *
 * The team branch is read with the cloud Worker's tree and file routes and written with its
 * commit route - one commit per save, a fast-forward of the head this tab read, redone on top
 * when a teammate saved first. Each person writes only their own file, as on the desktop, so
 * there is never anything to merge there.
 *
 * The code is a web project: a copy of one GitHub commit in the tab, with a hidden copy of that
 * commit (the base) beside it (githubProjects.ts). Catching up re-downloads the files teammates
 * changed, when nothing of the person's is unshared. Sync brings teammates' changes in file by
 * file - a three-way line merge where both sides changed one (merge3.ts) - and commits the
 * result straight onto the branch, never forced. Where both changed the same lines, both
 * versions go into the file between git's own conflict markers and nothing is pushed until
 * they are gone: the web has no rebase to undo, so the merge is left for the person or the AI
 * to finish, as git leaves a conflicted merge on a computer.
 */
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
} from "@adcode/collab";
import type { TeamBackend } from "../main/team/teamBackend.ts";
import { looksSecret, type CodeSync } from "../main/team/teamCode.ts";
import { TeamGitError, type TeamContents, type TeamFetch, type TeamRepo } from "../main/team/teamStore.ts";
import { GitHubError, type GitHubApi, type GitHubTree } from "./githubApi.ts";
import { projectChanges, type Change } from "./githubGit.ts";
import { baseDir, projectMeta, saveMeta, type GitHubProjectMeta } from "./githubProjects.ts";
import { deletedVersusChanged, merge3, type MergeLabels } from "./merge3.ts";
import * as vfs from "./shims/vfs.ts";

/** What one commit from the web can carry (the cloud Worker's limits). */
const MAX_FILES = 50;
const MAX_FILE_BYTES = 256_000;
const MAX_CHANGED_BYTES = 1_000_000;
const PEOPLE_LIMIT = 100;
const SAVE_ATTEMPTS = 4;
const SHARE_ATTEMPTS = 3;
/** Files fetched from GitHub at once. */
const CONCURRENCY = 6;

const LABELS: MergeLabels = { ours: "yours", theirs: "your teammates' (GitHub)" };
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface WebTeamBackendDeps {
  readonly api: () => GitHubApi;
}

/** Paths the cloud Worker refuses to write: kept out of a Sync rather than failing it. */
export function refusedOnTheWeb(path: string): boolean {
  const parts = path.toLowerCase().split("/");
  const name = parts.at(-1) ?? "";
  return looksSecret(path)
    || parts.some((part) => [".ssh", ".aws", ".gnupg"].includes(part))
    || [".netrc", ".git-credentials", ".envrc"].includes(name)
    || /^\.dev\.vars(\.|$)/.test(name)
    || /\.jks$/.test(name)
    || /^credentials$/.test(name)
    || (parts[0] === ".github" && parts[1] === "workflows");
}

/** Git's conflict markers, as merge3 writes them: a file still holding them is not ready to push. */
export function hasConflictMarkers(text: string): boolean {
  return /^<{7}( |$)[\s\S]*?^={7}\r?$[\s\S]*?^>{7}( |$)/m.test(text);
}

const isMoved = (error: unknown): boolean => error instanceof GitHubError && (error.code === "base-moved" || error.code === "github-conflict");
/** GitHub answers a branch that does not exist with 404, or 422 ("No commit found"), which the Worker calls a conflict. */
const isMissing = (error: unknown): boolean => error instanceof GitHubError && (error.code === "not-found" || error.code === "github-conflict");

function plainError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** GitHub's refusal of a write, as something a person can act on. */
function writeHelp(error: unknown): string {
  if (error instanceof GitHubError && (error.code === "github-permission" || error.status === 403)) {
    return "GitHub refused the change: you need write access to this repository. Ask its owner to add you on GitHub (Settings > Collaborators).";
  }
  if (error instanceof GitHubError && error.code === "github-not-connected") return "Connect GitHub again to save to the team.";
  return plainError(error);
}

function writeFile(path: string, content: string): void {
  vfs.mkdirSync(vfs.dirnameOf(path), { recursive: true });
  vfs.writeFileSync(path, content);
}

function removeFile(path: string): void {
  vfs.rmSync(path, { force: true });
}

function readFile(path: string): string | null {
  return vfs.existsSync(path) ? decoder.decode(vfs.readFileSync(path) as Uint8Array) : null;
}

async function inBatches<T, R>(items: readonly T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  const run = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++;
      out[index] = await work(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, items.length)) }, run));
  return out;
}

export function createWebTeamBackend(deps: WebTeamBackendDeps): TeamBackend {
  /** The team branch's trees by commit, so reading follows fetching without asking again. */
  const trees = new Map<string, GitHubTree>();
  /** The last team head seen per project, for when GitHub cannot be reached. */
  const lastHead = new Map<string, string>();
  const configs = new Map<string, TeamConfig | null>();
  let login: { readonly name: string; readonly at: number } | null = null;

  const meta = (repo: TeamRepo | string): GitHubProjectMeta | null => projectMeta(typeof repo === "string" ? repo : repo.root);

  function markSeen(project: GitHubProjectMeta, seen: boolean): void {
    const current = projectMeta(project.root) ?? project;
    if ((current.teamSeen === true) !== seen) saveMeta({ ...current, teamSeen: seen });
  }

  async function fetchTeam(repo: TeamRepo): Promise<TeamFetch> {
    const project = meta(repo);
    if (project === null) return { kind: "none" };
    try {
      const tree = await deps.api().tree(project.repo, TEAM_BRANCH);
      trees.set(tree.commit, tree);
      lastHead.set(project.root, tree.commit);
      markSeen(project, true);
      return { kind: "team", head: tree.commit };
    } catch (error) {
      if (isMissing(error)) {
        lastHead.delete(project.root);
        markSeen(project, false);
        return { kind: "none" };
      }
      return { kind: "offline", head: lastHead.get(project.root) ?? null, message: plainError(error) };
    }
  }

  async function treeAt(project: GitHubProjectMeta, commit: string): Promise<GitHubTree> {
    const known = trees.get(commit);
    if (known !== undefined) return known;
    const tree = await deps.api().tree(project.repo, commit);
    trees.set(commit, tree);
    return tree;
  }

  async function readTeam(repo: TeamRepo, head: string, cache: Map<string, TeamPerson | null>): Promise<TeamContents> {
    const project = meta(repo);
    if (project === null) return { config: null, people: [] };
    const tree = await treeAt(project, head);
    let config: TeamConfig | null = null;
    const configFile = tree.files.find((file) => file.path === "team.json");
    if (configFile !== undefined) {
      if (!configs.has(configFile.sha)) configs.set(configFile.sha, parseTeamConfig((await deps.api().file(project.repo, head, "team.json")).content));
      config = configs.get(configFile.sha) ?? null;
    }
    const files = tree.files
      .map((file) => ({ file, id: /^people\/([^/]+)\.json$/.exec(file.path)?.[1] }))
      .filter((entry): entry is { file: GitHubTree["files"][number]; id: string } => entry.id !== undefined && isTeamPersonId(entry.id))
      .slice(0, PEOPLE_LIMIT);
    const people = await inBatches(files, async ({ file, id }) => {
      // Keyed by name and content: a copy of one person's file under another's name is not them.
      const key = `${id}:${file.sha}`;
      if (!cache.has(key)) cache.set(key, parseTeamPerson((await deps.api().file(project.repo, head, file.path)).content, id));
      return cache.get(key) ?? null;
    });
    return { config, people: people.filter((person): person is TeamPerson => person !== null) };
  }

  /* ── Code ─────────────────────────────────────────────────────────────── */

  /** Paths whose content differs between two trees of the branch (added, changed or deleted). */
  function changedBetween(before: GitHubTree, after: GitHubTree): string[] {
    const was = new Map(before.files.map((file) => [file.path, file.sha]));
    const now = new Map(after.files.map((file) => [file.path, file.sha]));
    const paths = new Set<string>();
    for (const [path, sha] of now) if (was.get(path) !== sha) paths.add(path);
    for (const path of was.keys()) if (!now.has(path)) paths.add(path);
    return [...paths].sort();
  }

  /** Teammates' versions of the paths they changed: content, or null for a deleted file. */
  async function theirs(project: GitHubProjectMeta, tree: GitHubTree, paths: readonly string[]): Promise<Map<string, string | null>> {
    const present = new Set(tree.files.map((file) => file.path));
    const contents = await inBatches(paths, async (path) => (present.has(path) ? (await deps.api().file(project.repo, tree.commit, path)).content : null));
    return new Map(paths.map((path, index) => [path, contents[index] ?? null]));
  }

  /**
   * Bring the branch's newer commit into the project: files only teammates changed are taken
   * as they are; files both changed are merged, with markers where the same lines differ.
   * The base becomes the newer commit. Returns how many files came in, and which conflict.
   */
  async function bringIn(project: GitHubProjectMeta, latest: GitHubTree): Promise<{ readonly pulled: number; readonly conflicts: readonly string[]; readonly project: GitHubProjectMeta }> {
    const base = await treeAt(project, project.commit);
    const paths = changedBetween(base, latest);
    const incoming = await theirs(project, latest, paths);
    const mine = new Map(projectChanges(project).map((change) => [change.path, change]));
    const baseRoot = baseDir(project);
    const conflicts: string[] = [];
    for (const path of paths) {
      const next = incoming.get(path) ?? null;
      const working = `${project.root}/${path}`;
      const original = `${baseRoot}/${path}`;
      const ours: Change | undefined = mine.get(path);
      if (ours === undefined) {
        if (next === null) removeFile(working); else writeFile(working, next);
      } else if (ours.after !== next) {
        const was = readFile(original);
        if (ours.after !== null && next !== null) {
          const merged = merge3(was ?? "", ours.after, next, LABELS);
          writeFile(working, merged.text);
          if (merged.conflicts > 0) conflicts.push(path);
        } else if (ours.after === null && next !== null) {
          writeFile(working, deletedVersusChanged(next, LABELS, "ours"));
          conflicts.push(path);
        } else if (ours.after !== null && next === null) {
          writeFile(working, deletedVersusChanged(ours.after, LABELS, "theirs"));
          conflicts.push(path);
        }
      }
      if (next === null) removeFile(original); else writeFile(original, next);
    }
    const moved: GitHubProjectMeta = { ...project, commit: latest.commit };
    saveMeta(moved);
    return { pulled: paths.length, conflicts, project: moved };
  }

  async function catchUp(repo: TeamRepo): Promise<CodeSync> {
    const project = meta(repo);
    if (project === null) return { kind: "blocked", message: "This project was not opened from GitHub." };
    if (projectChanges(project).length > 0) return { kind: "blocked", message: "You have changes that are not shared yet." };
    let latest: GitHubTree;
    try {
      latest = await deps.api().tree(project.repo, project.branch);
    } catch (error) {
      return { kind: "blocked", message: plainError(error) };
    }
    if (latest.commit === project.commit) return { kind: "done", branch: project.branch, pulled: 0, pushed: 0, left: [] };
    trees.set(latest.commit, latest);
    const result = await bringIn(project, latest);
    return { kind: "done", branch: project.branch, pulled: result.pulled, pushed: 0, left: [] };
  }

  async function shareCode(repo: TeamRepo, message: string): Promise<CodeSync> {
    let project = meta(repo);
    if (project === null) return { kind: "blocked", message: "This project was not opened from GitHub, so there is no branch to share to. Open it with Open from GitHub." };
    const branch = project.branch;
    const marked = projectChanges(project).filter((change) => change.after !== null && hasConflictMarkers(change.after)).map((change) => change.path);
    if (marked.length > 0) return { kind: "conflict", branch, files: marked, marked: true };
    let pulled = 0;
    for (let attempt = 0; attempt < SHARE_ATTEMPTS; attempt += 1) {
      let latest: GitHubTree;
      try {
        latest = await deps.api().tree(project.repo, branch);
      } catch (error) {
        return { kind: "blocked", message: plainError(error) };
      }
      trees.set(latest.commit, latest);
      if (latest.commit !== project.commit) {
        const brought = await bringIn(project, latest);
        project = brought.project;
        pulled += brought.pulled;
        if (brought.conflicts.length > 0) return { kind: "conflict", branch, files: brought.conflicts, marked: true };
      }
      const changes = projectChanges(project);
      const left = changes.filter((change) => refusedOnTheWeb(change.path)).map((change) => change.path);
      const sending = changes.filter((change) => !refusedOnTheWeb(change.path));
      if (sending.length === 0) return { kind: "done", branch, pulled, pushed: 0, left };
      if (sending.length > MAX_FILES) return { kind: "blocked", message: `One Sync from the web carries ${String(MAX_FILES)} files; this has ${String(sending.length)}. Discard some changes, or Sync part of them first.` };
      let total = 0;
      for (const change of sending) {
        const bytes = change.after === null ? 0 : encoder.encode(change.after).length;
        total += bytes;
        if (bytes > MAX_FILE_BYTES) return { kind: "blocked", message: `${change.path} is larger than 256 KB, more than GitHub takes from the web in one file.` };
        if (change.after?.includes("\0") === true) return { kind: "blocked", message: `${change.path} isn't text, so it can't be shared from the web.` };
      }
      if (total > MAX_CHANGED_BYTES) return { kind: "blocked", message: "These changes add up to more than 1 MB. Discard some, or share them in two Syncs." };
      try {
        const committed = await deps.api().commit({
          repo: project.repo,
          branch,
          parent: project.commit,
          message: message.trim() || "Team changes",
          files: sending.map((change) => ({ path: change.path, content: change.after })),
        });
        // What was sent is now the branch: the base takes it, so the Changes list empties.
        const baseRoot = baseDir(project);
        for (const change of sending) {
          if (change.after === null) removeFile(`${baseRoot}/${change.path}`);
          else writeFile(`${baseRoot}/${change.path}`, change.after);
        }
        trees.delete(committed.commit);
        saveMeta({ ...project, commit: committed.commit });
        return { kind: "done", branch, pulled, pushed: 1, left };
      } catch (error) {
        if (isMoved(error)) continue;
        return { kind: "blocked", message: `GitHub refused the push: ${writeHelp(error)}` };
      }
    }
    return { kind: "blocked", message: "A teammate pushed at the same moment twice in a row. Press Sync again." };
  }

  return {
    async identity() {
      // Who is signed in to GitHub, asked again at most every ten minutes.
      if (login === null || Date.now() - login.at > 10 * 60_000) {
        const status = await deps.api().status().catch(() => null);
        login = status?.connected === true && status.login !== null ? { name: status.login, at: Date.now() } : null;
      }
      return login === null ? null : { name: login.name, email: `${login.name}@users.noreply.github.com` };
    },
    async branch(repo) {
      return meta(repo)?.branch ?? "";
    },
    async seenTeam(root) {
      return meta(root)?.teamSeen === true;
    },
    fetchTeam,
    readTeam,

    async saveTeam(repo, save) {
      const project = meta(repo);
      if (project === null) throw new TeamGitError("This project was not opened from GitHub.");
      const message = save.message.replace(/[\u0000-\u001f]/g, " ").slice(0, 200) || "Team status";
      for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
        const fetched = await fetchTeam(repo);
        if (fetched.kind === "offline") throw new TeamGitError(`GitHub could not be reached: ${fetched.message}`);
        const parent = fetched.kind === "team" ? fetched.head : null;
        if (parent === null && save.config === undefined) throw new TeamGitError("This project's team has ended - its adcode-team branch is gone from GitHub. Start the team again from Team.");
        const present = new Set(parent === null ? [] : (await treeAt(project, parent)).files.map((file) => file.path));
        const files: { path: string; content: string | null }[] = [];
        if ("remove" in save.person) {
          const gone = `people/${save.person.remove}.json`;
          if (present.has(gone)) files.push({ path: gone, content: null });
        } else {
          files.push({ path: `people/${save.person.id}.json`, content: serializeTeamPerson(save.person) });
        }
        if (save.config !== undefined && !present.has("team.json")) {
          files.push({ path: "team.json", content: serializeTeamConfig(save.config) });
          if (!present.has("README.md")) files.push({ path: "README.md", content: TEAM_BRANCH_README });
        }
        if (files.length === 0 && parent !== null) return parent;
        try {
          const committed = await deps.api().commit({ repo: project.repo, branch: TEAM_BRANCH, parent, message, files });
          lastHead.set(project.root, committed.commit);
          markSeen(project, true);
          return committed.commit;
        } catch (error) {
          // A teammate saved first: go again on top of theirs.
          if (isMoved(error)) continue;
          throw new TeamGitError(writeHelp(error));
        }
      }
      throw new TeamGitError("Teammates kept saving at the same moment. Try again in a few seconds.");
    },

    catchUp,
    shareCode,
  };
}
