/**
 * Sharing the code itself: bring in what teammates pushed (a rebase onto GitHub's branch)
 * and send what you made (a commit and a push). Never forces; a conflict is undone and named;
 * files that look like secrets are never picked up by the commit. Git is passed in.
 */
import type { GitExec } from "./gitExec.ts";

export interface CodeRepo {
  readonly exec: GitExec;
  readonly root: string;
  readonly remote: string;
}

export type CodeSync =
  | {
      readonly kind: "done";
      readonly branch: string;
      readonly pulled: number;
      readonly pushed: number;
      readonly left: readonly string[];
    }
  /** Theirs and yours changed the same lines; nothing was lost, nothing was pushed. */
  | {
      readonly kind: "conflict";
      readonly branch: string;
      readonly files: readonly string[];
      /** The web: both versions were written into the files between conflict markers (no rebase to undo). */
      readonly marked?: boolean;
    }
  /** Not a state ADCode will sync from: say why. */
  | { readonly kind: "blocked"; readonly message: string };

/** Paths a commit made by ADCode never picks up, whatever the project's .gitignore says. */
export const SECRET_PATHSPECS: readonly string[] = [
  "**/.env",
  "**/.env.*",
  "**/*.pem",
  "**/*.key",
  "**/*.p12",
  "**/*.pfx",
  "**/id_rsa*",
  "**/id_ed25519*",
  "**/.npmrc",
  "**/.pypirc",
  "**/credentials.json",
  "**/service-account*.json",
  "**/*.keystore",
].map((glob) => `:(exclude,glob)${glob}`);

/** Whether a path is one SECRET_PATHSPECS leaves out (for telling the person). */
export function looksSecret(path: string): boolean {
  const name = path.replace(/\\/g, "/").split("/").pop() ?? "";
  return /^\.env(\..*)?$|\.(pem|key|p12|pfx|keystore)$|^id_(rsa|ed25519)|^\.npmrc$|^\.pypirc$|^credentials\.json$|^service-account.*\.json$/i.test(
    name,
  );
}

async function git(
  repo: CodeRepo,
  args: readonly string[],
): Promise<{ readonly ok: boolean; readonly out: string; readonly err: string }> {
  const result = await repo.exec.run(args, { cwd: repo.root });
  return { ok: result.code === 0, out: result.stdout, err: result.stderr || result.stdout };
}

function firstLine(text: string): string {
  return (
    text
      .split(/\r?\n/)
      .map((line) => line.replace(/^(fatal|error|hint):\s*/i, "").trim())
      .find((line) => line.length > 0) ?? ""
  );
}

async function count(repo: CodeRepo, ...range: string[]): Promise<number> {
  const result = await git(repo, ["rev-list", "--count", ...range]);
  return result.ok ? Number(result.out.trim()) || 0 : 0;
}

async function currentBranch(repo: CodeRepo): Promise<string | null> {
  const result = await git(repo, ["symbolic-ref", "--quiet", "--short", "HEAD"]);
  const branch = result.out.trim();
  return result.ok && branch.length > 0 ? branch : null;
}

/** Files git says are mid-merge, from porcelain v1 status. */
async function unmerged(repo: CodeRepo): Promise<string[]> {
  const result = await git(repo, ["diff", "--name-only", "--diff-filter=U", "-z"]);
  return result.out.split("\0").filter((path) => path.length > 0);
}

async function operationInProgress(repo: CodeRepo): Promise<boolean> {
  for (const name of ["MERGE_HEAD", "REBASE_HEAD", "CHERRY_PICK_HEAD"]) {
    if ((await git(repo, ["rev-parse", "--verify", "--quiet", name])).ok) return true;
  }
  return false;
}

/** Brings the branch from GitHub; null when GitHub has no such branch yet. */
async function fetchBranch(
  repo: CodeRepo,
  branch: string,
): Promise<{ readonly ref: string | null } | { readonly error: string }> {
  const ref = `refs/remotes/${repo.remote}/${branch}`;
  const fetched = await git(repo, [
    "fetch",
    "--no-tags",
    "--quiet",
    repo.remote,
    `+refs/heads/${branch}:${ref}`,
  ]);
  if (fetched.ok) return { ref };
  if (/couldn't find remote ref/i.test(fetched.err)) return { ref: null };
  return { error: firstLine(fetched.err) || "GitHub could not be reached." };
}

/** Rebases this branch onto GitHub's; on a conflict, undoes the rebase and names the files. */
async function bringIn(
  repo: CodeRepo,
  ref: string,
): Promise<
  | { readonly pulled: number }
  | { readonly conflict: readonly string[] }
  | { readonly error: string }
> {
  const incoming = await count(repo, `HEAD..${ref}`);
  if (incoming === 0) return { pulled: 0 };
  const rebased = await git(repo, ["-c", "core.editor=true", "rebase", "--autostash", ref]);
  if (rebased.ok) return { pulled: incoming };
  const files = await unmerged(repo);
  await git(repo, ["rebase", "--abort"]);
  if (files.length > 0) return { conflict: files };
  return { error: firstLine(rebased.err) || "Git could not bring in your teammates' changes." };
}

/** Before an agent turn: teammates' latest, only when there is nothing of the person's in the way. */
export async function catchUp(repo: CodeRepo): Promise<CodeSync> {
  const branch = await currentBranch(repo);
  if (branch === null)
    return {
      kind: "blocked",
      message: "This copy is not on a branch, so there is nothing to bring in.",
    };
  if (await operationInProgress(repo))
    return { kind: "blocked", message: "A merge or rebase is in progress here." };
  const status = await git(repo, ["status", "--porcelain=v1", "--untracked-files=no"]);
  if (!status.ok) return { kind: "blocked", message: firstLine(status.err) };
  // Uncommitted changes of the person's own: leave them be, the next Sync combines them.
  if (status.out.trim().length > 0)
    return { kind: "blocked", message: "You have changes that are not shared yet." };
  const fetched = await fetchBranch(repo, branch);
  if ("error" in fetched) return { kind: "blocked", message: fetched.error };
  if (fetched.ref === null) return { kind: "done", branch, pulled: 0, pushed: 0, left: [] };
  const result = await bringIn(repo, fetched.ref);
  if ("conflict" in result) return { kind: "conflict", branch, files: result.conflict };
  if ("error" in result) return { kind: "blocked", message: result.error };
  return { kind: "done", branch, pulled: result.pulled, pushed: 0, left: [] };
}

/**
 * Sync: commit what changed here (secrets left out), bring in teammates' work on top of
 * GitHub's copy of the branch, and push. A push that loses a race goes round once more.
 */
export async function shareCode(
  repo: CodeRepo,
  message: string,
  expectedBranch?: string,
): Promise<CodeSync> {
  const branch = await currentBranch(repo);
  if (expectedBranch !== undefined && branch !== expectedBranch) {
    return {
      kind: "blocked",
      message: "The branch changed. Refresh Team and confirm the branch again.",
    };
  }
  if (branch === null)
    return {
      kind: "blocked",
      message: "This copy is not on a branch. Switch to one in Source Control, then Sync.",
    };
  if ((await operationInProgress(repo)) || (await unmerged(repo)).length > 0) {
    return {
      kind: "blocked",
      message: "A merge or rebase is in progress here. Finish it (or ask the AI to), then Sync.",
    };
  }
  const added = await git(repo, ["add", "-A", "--", ".", ...SECRET_PATHSPECS]);
  if (!added.ok)
    return { kind: "blocked", message: firstLine(added.err) || "Git could not stage the changes." };
  const untracked = await git(repo, ["ls-files", "--others", "--exclude-standard", "-z"]);
  const left = untracked.out.split("\0").filter((path) => path.length > 0 && looksSecret(path));
  const staged = await git(repo, ["diff", "--cached", "--quiet"]);
  if (!staged.ok) {
    const committed = await git(repo, [
      "commit",
      "--quiet",
      "-m",
      message.trim() || "Team changes",
    ]);
    // A project's own commit check (a pre-commit hook) refused it: its words are the useful part.
    if (!committed.ok)
      return { kind: "blocked", message: `The commit was refused: ${firstLine(committed.err)}` };
  }
  let pulled = 0;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const fetched = await fetchBranch(repo, branch);
    if ("error" in fetched) return { kind: "blocked", message: fetched.error };
    if (fetched.ref !== null) {
      const result = await bringIn(repo, fetched.ref);
      if ("conflict" in result) return { kind: "conflict", branch, files: result.conflict };
      if ("error" in result) return { kind: "blocked", message: result.error };
      pulled += result.pulled;
    }
    // A branch new to GitHub sends only what no branch there has yet.
    const outgoing =
      fetched.ref === null
        ? await count(repo, "HEAD", "--not", `--remotes=${repo.remote}`)
        : await count(repo, `${fetched.ref}..HEAD`);
    if (outgoing === 0) return { kind: "done", branch, pulled, pushed: 0, left };
    const upstream = await git(repo, [
      "rev-parse",
      "--abbrev-ref",
      "--symbolic-full-name",
      "@{upstream}",
    ]);
    const pushed = await git(repo, [
      "push",
      "--quiet",
      ...(upstream.ok ? [] : ["--set-upstream"]),
      repo.remote,
      `HEAD:refs/heads/${branch}`,
    ]);
    if (pushed.ok) {
      await git(repo, ["update-ref", `refs/remotes/${repo.remote}/${branch}`, "HEAD"]);
      return { kind: "done", branch, pulled, pushed: outgoing, left };
    }
    if (!/\[rejected\]|non-fast-forward|fetch first/i.test(pushed.err))
      return { kind: "blocked", message: `GitHub refused the push: ${firstLine(pushed.err)}` };
  }
  return {
    kind: "blocked",
    message: "A teammate pushed at the same moment twice in a row. Press Sync again.",
  };
}
