// oxlint-disable effecttsgo/node-builtin-import -- Runs the git binary and nothing else; no Effect needed.
/**
 * Running `git`, via `execFile`.
 *
 * `execFile` and not `exec`: the latter goes through a shell, which would put every branch name
 * and path one metacharacter away from arbitrary command execution. Arguments are always an
 * array and a shell is never used.
 */
import * as NodeChildProcess from "node:child_process";

export interface GitExecResult {
  readonly stdout: string;
  readonly stderr: string;
  readonly code: number;
}

/** How one git command runs: where, and - for plumbing such as `hash-object --stdin` - what it reads. */
export interface GitExecOptions {
  readonly cwd: string;
  /** Written to git's standard input, which is then closed. */
  readonly input?: string;
}

/** The seam that keeps the team code testable without a real repository. */
export interface GitExec {
  run(args: readonly string[], options: GitExecOptions): Promise<GitExecResult>;
}

/** Generous enough for a push over a slow link, bounded so a hung git cannot wedge the app. */
const TIMEOUT_MS = 120_000;
const MAX_BUFFER = 32 * 1024 * 1024;

export const nodeGitExec: GitExec = {
  run(args, options) {
    return new Promise((resolve) => {
      const child = NodeChildProcess.execFile(
        "git",
        [...args],
        {
          cwd: options.cwd,
          timeout: TIMEOUT_MS,
          maxBuffer: MAX_BUFFER,
          windowsHide: true,
          env: {
            ...process.env,
            // Git must never stop to ask: a credential prompt would block the child forever.
            GIT_TERMINAL_PROMPT: "0",
            GIT_ASKPASS: "",
            GIT_OPTIONAL_LOCKS: "0",
          },
        },
        (error, stdout, stderr) => {
          if (error === null) return resolve({ stdout, stderr, code: 0 });
          // git ran and exited non-zero: its own words are the useful ones. It could not be run
          // at all (missing, timed out): Node's message is all there is.
          const raw = (error as { code?: unknown }).code;
          const ranAndFailed = typeof raw === "number";
          resolve({
            stdout,
            stderr: ranAndFailed ? stderr : stderr || error.message,
            code: ranAndFailed ? raw : 1,
          });
        },
      );
      if (options.input !== undefined) child.stdin?.end(options.input);
    });
  },
};
