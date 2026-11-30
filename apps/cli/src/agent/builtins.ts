/**
 * The jobs the terminal has a name for. Each is a prompt the agent carries out with its
 * ordinary tools and rules, so `adcode commit` asks before it runs `git commit` exactly as
 * any other command would - there is no second, privileged path.
 */

export interface BuiltinJob {
  readonly name: "init" | "review" | "commit";
  readonly shown: string;
  readonly prompt: (extra: string) => string;
}

export const INIT_JOB: BuiltinJob = {
  name: "init",
  shown: "/init · write AGENTS.md for this project",
  prompt: (extra) => [
    "Create or update AGENTS.md at the workspace root: the instructions every coding agent (ADCode, Claude Code, Codex, OpenCode) reads before working here.",
    "First look at the project: the README, package or build files, the folder layout, the test and lint setup, and any existing AGENTS.md, CLAUDE.md or .cursor rules.",
    "Then write a concise file (under 150 lines) with: what the project is in two sentences; how to install, build, run, test and lint, as exact commands; the layout and where things live; conventions that are not obvious from the code; and traps a newcomer would hit.",
    "Keep what an existing AGENTS.md already says unless it is wrong. Do not invent commands: only list ones you found in the project's files.",
    extra.length > 0 ? `Also: ${extra}` : "",
  ].filter((line) => line.length > 0).join("\n"),
};

export const REVIEW_JOB: BuiltinJob = {
  name: "review",
  shown: "/review · review the uncommitted changes",
  prompt: (extra) => [
    "Review the uncommitted changes in this repository.",
    "Run `git status` and `git diff HEAD` (and `git diff --cached` if anything is staged) to see them; read the surrounding code where a change needs context.",
    "Report real problems only, most important first: bugs, broken edge cases, security issues, missing error handling, and tests that no longer cover the change. For each, give the file and line, what goes wrong, and a concrete fix.",
    "Do not change any files. If everything looks right, say so in one line.",
    extra.length > 0 ? `Focus on: ${extra}` : "",
  ].filter((line) => line.length > 0).join("\n"),
};

export const COMMIT_JOB: BuiltinJob = {
  name: "commit",
  shown: "/commit · write a commit message and commit",
  prompt: (extra) => [
    "Commit the current changes in this repository.",
    "Run `git status` and `git diff --cached`; if nothing is staged, look at `git diff` and stage the files that belong together with `git add` (never secrets, build output or unrelated work).",
    "Read `git log --oneline -10` and match the repository's message style. Write a message with a short summary line and, when the change needs it, a body explaining why.",
    "Then run `git commit` with that message. Do not push.",
    extra.length > 0 ? `Note: ${extra}` : "",
  ].filter((line) => line.length > 0).join("\n"),
};

export const BUILTIN_JOBS: Readonly<Record<string, BuiltinJob>> = {
  init: INIT_JOB,
  review: REVIEW_JOB,
  commit: COMMIT_JOB,
};
