// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date -- Plain Node: runs the git binary and parses its text, no Effect needed.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

import type {
  ProjectFileCommit,
  ProjectFileHistoryInput,
  ProjectFileHistoryResult,
} from "@t3tools/contracts";

const FIELD = "\u001f";
const RECORD = "\u001e";
const LOG_FORMAT = `--format=%H${FIELD}%h${FIELD}%an${FIELD}%aI${FIELD}%s${RECORD}`;
const HISTORY_LIMIT = 40;
const GIT_TIMEOUT_MS = 10_000;
const ALL_ZEROS = /^0{40}$/;

/** The commits in the output of `git log` run with {@link LOG_FORMAT}, newest first. */
export function parseLog(output: string): ProjectFileCommit[] {
  const commits: ProjectFileCommit[] = [];
  for (const record of output.split(RECORD)) {
    const [hash, shortHash, author, date, subject] = record.trim().split(FIELD);
    if (hash === undefined || shortHash === undefined || date === undefined) continue;
    commits.push({ hash, shortHash, author: author ?? "", date, subject: subject ?? "" });
  }
  return commits;
}

/**
 * The commit behind one line, from `git blame --porcelain`. A line that is not committed yet is
 * blamed on an all-zero hash, which is reported as `uncommitted` with no commit.
 */
export function parseBlame(output: string): {
  readonly commit?: ProjectFileCommit;
  readonly uncommitted: boolean;
} {
  const lines = output.split("\n");
  const hash = lines[0]?.split(" ")[0] ?? "";
  if (ALL_ZEROS.test(hash)) return { uncommitted: true };
  if (!/^[0-9a-f]{40}$/.test(hash)) return { uncommitted: false };
  let author = "";
  let time = 0;
  let subject = "";
  for (const line of lines) {
    if (line.startsWith("author ")) author = line.slice("author ".length);
    else if (line.startsWith("author-time ")) time = Number(line.slice("author-time ".length));
    else if (line.startsWith("summary ")) subject = line.slice("summary ".length);
  }
  const date = Number.isFinite(time) && time > 0 ? new Date(time * 1000).toISOString() : "";
  return {
    commit: { hash, shortHash: hash.slice(0, 7), author, date, subject },
    uncommitted: false,
  };
}

interface GitRun {
  readonly code: number | "missing";
  readonly stdout: string;
  readonly stderr: string;
}

function git(cwd: string, args: readonly string[]): Promise<GitRun> {
  return new Promise((resolve) => {
    NodeChildProcess.execFile(
      "git",
      [...args],
      { cwd, timeout: GIT_TIMEOUT_MS, maxBuffer: 4_000_000, windowsHide: true },
      (error, stdout, stderr) => {
        if (error === null) return resolve({ code: 0, stdout, stderr });
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") return resolve({ code: "missing", stdout, stderr });
        resolve({
          code: typeof code === "number" ? code : 1,
          stdout,
          stderr: stderr || error.message,
        });
      },
    );
  });
}

const empty = { commits: [], uncommitted: false } as const;

/** The path as git wants it: inside the project, forward slashes, or null when it escapes. */
export function projectRelativePath(cwd: string, relativePath: string): string | null {
  const root = NodePath.resolve(cwd);
  const relative = NodePath.relative(root, NodePath.resolve(root, relativePath));
  if (relative.length === 0 || relative.startsWith("..") || NodePath.isAbsolute(relative)) {
    return null;
  }
  return relative.split(NodePath.sep).join("/");
}

/** The commits that changed a file and, when a line is given, who last changed that line. */
export async function fileHistory(
  input: ProjectFileHistoryInput,
): Promise<ProjectFileHistoryResult> {
  const path = projectRelativePath(input.cwd, input.relativePath);
  if (path === null) {
    return { status: "failed", message: "That file is outside the project.", ...empty };
  }

  const tracked = await git(input.cwd, ["ls-files", "--error-unmatch", "--", path]);
  if (tracked.code === "missing") {
    return { status: "no-git", message: "Git is not installed.", ...empty };
  }
  if (tracked.code !== 0) {
    const text = tracked.stderr.toLowerCase();
    if (text.includes("not a git repository")) {
      return { status: "no-git", message: "This folder is not a git repository.", ...empty };
    }
    return { status: "untracked", message: "Git has not recorded this file yet.", ...empty };
  }

  const log = await git(input.cwd, [
    "log",
    "--follow",
    `-n${HISTORY_LIMIT}`,
    LOG_FORMAT,
    "--",
    path,
  ]);
  if (log.code !== 0) {
    return { status: "failed", message: log.stderr.trim() || "git log failed.", ...empty };
  }
  const commits = parseLog(log.stdout);

  if (input.line === undefined) return { status: "ok", commits, uncommitted: false };

  const blame = await git(input.cwd, [
    "blame",
    "--porcelain",
    "-L",
    `${input.line},${input.line}`,
    "--",
    path,
  ]);
  // A line past the end of the committed file is a line typed since: nothing to blame.
  if (blame.code !== 0) return { status: "ok", commits, uncommitted: true };
  const result = parseBlame(blame.stdout);
  return {
    status: "ok",
    commits,
    uncommitted: result.uncommitted,
    ...(result.commit === undefined ? {} : { blame: result.commit }),
  };
}
