// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-date -- Plain Node: an append-only log beside the server's own; no Effect needed.
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import type { ProjectTeamProblem } from "@t3tools/contracts";

/**
 * What Team did on this computer, for whoever has to find out why it did not work: every
 * operation as one line of `logs/team.log`, and the recent failures for the Team page.
 * Lines carry the operation, outcome, duration, a fixed code and git's or GitHub's first line,
 * never note text, prompts or file names.
 */

export type TeamOperation =
  | "status"
  | "join"
  | "leave"
  | "note"
  | "sync"
  | "publish"
  | "brief"
  | "agent-status"
  | "agent-note";

export type TeamOutcome = "ok" | "failed" | "offline" | "conflict" | "blocked" | "skipped";

export interface TeamRecord {
  readonly op: TeamOperation;
  readonly outcome: TeamOutcome;
  readonly root: string;
  readonly ms: number;
  readonly code?: string;
  readonly message?: string;
}

const PROBLEMS_KEPT = 40;
const PROBLEMS_SHOWN = 8;
const LOG_MAX_BYTES = 1_000_000;
const MESSAGE_MAX = 240;

let logPath: string | null = null;
let writing: Promise<void> = Promise.resolve();
const problems: Array<ProjectTeamProblem & { readonly root: string }> = [];
const counts = new Map<string, number>();

/** Called once the server knows its logs folder; until then records stay in memory only. */
export function configureTeamLog(logsDir: string): void {
  logPath = NodePath.join(logsDir, "team.log");
}

/** A fixed word for what went wrong, read from the message a person would see. */
export function teamProblemCode(message: string): string {
  const text = message.toLowerCase();
  if (/could not be reached|could not resolve|timed out|network|unable to access/.test(text))
    return "offline";
  if (/write access|permission|403|authentication|could not read username/.test(text))
    return "no-access";
  if (/branch's rules|branch rules|protected branch/.test(text)) return "branch-rules";
  if (/kept saving at the same moment/.test(text)) return "busy";
  if (/team has ended|branch is gone/.test(text)) return "team-ended";
  if (/not a git repository|could not read this folder/.test(text)) return "not-git";
  if (/git is not installed/.test(text)) return "no-git";
  if (/not connected to github|other than github/.test(text)) return "no-github";
  if (/name and email/.test(text)) return "no-identity";
  if (/join the team/.test(text)) return "not-joined";
  if (/same lines/.test(text)) return "conflict";
  return "other";
}

function line(record: TeamRecord, at: number): string {
  return `${JSON.stringify({
    at: new Date(at).toISOString(),
    op: record.op,
    outcome: record.outcome,
    ms: Math.round(record.ms),
    root: record.root,
    ...(record.code === undefined ? {} : { code: record.code }),
    ...(record.message === undefined ? {} : { message: record.message.slice(0, MESSAGE_MAX) }),
  })}\n`;
}

async function append(text: string): Promise<void> {
  if (logPath === null) return;
  const path = logPath;
  const size = await NodeFSP.stat(path).then(
    (stat) => stat.size,
    () => 0,
  );
  // One older file is kept, so the log never grows past about twice the limit.
  if (size > LOG_MAX_BYTES) await NodeFSP.rename(path, `${path}.1`).catch(() => undefined);
  await NodeFSP.appendFile(path, text, "utf8");
}

/** Notes one Team operation. Never throws and never waits for the disk. */
export function recordTeam(record: TeamRecord): void {
  const at = Date.now();
  const key = `${record.op}:${record.outcome}`;
  counts.set(key, (counts.get(key) ?? 0) + 1);
  if (record.outcome !== "ok" && record.outcome !== "skipped") {
    problems.unshift({
      at,
      root: record.root,
      action: record.op,
      code: record.code ?? record.outcome,
      message: (record.message ?? "").slice(0, MESSAGE_MAX),
    });
    problems.length = Math.min(problems.length, PROBLEMS_KEPT);
  }
  const text = line(record, at);
  writing = writing.then(() => append(text)).catch(() => undefined);
}

/** This project's recent problems, newest first. */
export function teamProblems(root: string): ProjectTeamProblem[] {
  return problems
    .filter((problem) => problem.root === root)
    .slice(0, PROBLEMS_SHOWN)
    .map(({ root: _root, ...problem }) => problem);
}

/** How many of each operation and outcome since the server started, as `op:outcome`. */
export function teamCounts(): ReadonlyMap<string, number> {
  return counts;
}

/** Waits for queued log lines; for tests. */
export function flushTeamLog(): Promise<void> {
  return writing;
}

/** Forgets everything; for tests. */
export function resetTeamTelemetry(): void {
  problems.length = 0;
  counts.clear();
  logPath = null;
}
