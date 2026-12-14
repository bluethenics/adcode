import {
  teamDoingFrom,
  teamLogFiles,
  teamTurnSummary,
  withTeamActivity,
  withTeamLog,
  type TeamLogKind,
  type TeamPerson,
} from "@adcode/team";

import type { recordTeam as RecordTeam } from "./TeamTelemetry.ts";
import { teamProblemCode } from "./TeamTelemetry.ts";

export interface TeamPublisherDeps {
  /** Rewrites this person's own file on the folder's team; "skipped" when they are on none. */
  readonly update: (
    root: string,
    change: (mine: TeamPerson, branch: string) => TeamPerson,
    message: (name: string) => string,
  ) => Promise<"saved" | "skipped">;
  /** The files changed and not committed in the folder. */
  readonly changedFiles: (root: string) => Promise<ReadonlySet<string>>;
  readonly record: typeof RecordTeam;
  readonly now: () => number;
}

interface Run {
  readonly doing: string;
  readonly request: string;
  readonly since: number;
}

interface PendingLog {
  readonly kind: TeamLogKind;
  readonly text: string;
  readonly files: Promise<readonly string[]>;
  readonly at: number;
}

/** Finished-work lines kept for a folder while GitHub cannot be reached. */
const PENDING_LOG_LIMIT = 10;

/**
 * Tells the team "working on X" when a turn starts and "finished Y" when it ends; chats in one
 * folder combine. Writes to a folder never overlap and changes during one fold into one more, so
 * a burst of turns costs two pushes. A failed write keeps its finished lines for the next.
 */
export class TeamPublisher {
  private readonly runs = new Map<string, Map<string, Run>>();
  private readonly pending = new Map<string, PendingLog[]>();
  private readonly writing = new Map<string, Promise<void>>();
  private readonly again = new Set<string>();
  private readonly deps: TeamPublisherDeps;

  constructor(deps: TeamPublisherDeps) {
    this.deps = deps;
  }

  /** A turn began in `root` for this request. */
  started(root: string, runId: string, request: string): void {
    const runs = this.runs.get(root) ?? new Map<string, Run>();
    if (runs.has(runId)) return;
    runs.set(runId, { doing: teamDoingFrom(request), request, since: this.deps.now() });
    this.runs.set(root, runs);
    this.schedule(root);
  }

  /** A turn ended; `answer` is the agent's last reply, when it gave one. */
  ended(root: string, runId: string, completed: boolean, answer: string): void {
    const runs = this.runs.get(root);
    const run = runs?.get(runId);
    if (runs === undefined || run === undefined) return;
    runs.delete(runId);
    if (runs.size === 0) this.runs.delete(root);
    const list = this.pending.get(root) ?? [];
    list.push({
      kind: completed ? "done" : "stopped",
      text: completed ? teamTurnSummary(answer, run.request) : run.doing,
      files: completed ? this.files(root).then(teamLogFiles) : Promise.resolve([]),
      at: this.deps.now(),
    });
    this.pending.set(root, list.slice(-PENDING_LOG_LIMIT));
    this.schedule(root);
  }

  /**
   * Writes again for folders with a turn going on, so their status never looks stale, and for
   * folders whose last write failed, so finished work still reaches the team.
   */
  refresh(): void {
    for (const root of new Set([...this.runs.keys(), ...this.pending.keys()])) this.schedule(root);
  }

  isWorking(root: string): boolean {
    return (this.runs.get(root)?.size ?? 0) > 0;
  }

  /** Resolves when every write queued so far has finished; for tests and shutdown. */
  async idle(): Promise<void> {
    while (this.writing.size > 0) await Promise.all(this.writing.values());
  }

  private schedule(root: string): void {
    if (this.writing.has(root)) {
      this.again.add(root);
      return;
    }
    const write = this.write(root).finally(() => {
      this.writing.delete(root);
      if (this.again.delete(root)) this.schedule(root);
    });
    this.writing.set(root, write);
  }

  private async files(root: string): Promise<readonly string[]> {
    return [...(await this.deps.changedFiles(root).catch(() => new Set<string>()))];
  }

  private async write(root: string): Promise<void> {
    const started = this.deps.now();
    const logs = this.pending.get(root) ?? [];
    this.pending.delete(root);
    const runs = [...(this.runs.get(root)?.values() ?? [])];
    try {
      const [files, finished] = await Promise.all([
        runs.length > 0 ? this.files(root) : [],
        Promise.all(logs.map(async (log) => ({ ...log, files: await log.files }))),
      ]);
      const now = this.deps.now();
      const outcome = await this.deps.update(
        root,
        (mine, branch) => {
          let next = withTeamActivity(
            mine,
            runs.map((run) => ({ doing: run.doing, files, since: run.since })),
            branch,
            now,
          );
          for (const log of finished) {
            next = withTeamLog(next, log, log.at);
          }
          return { ...next, at: now };
        },
        (name) =>
          runs.length > 0
            ? `${name} is working`
            : logs.some((log) => log.kind === "done")
              ? `${name} finished a task`
              : `${name} stopped`,
      );
      this.deps.record({
        op: "publish",
        outcome: outcome === "saved" ? "ok" : "skipped",
        root,
        ms: this.deps.now() - started,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // Finished lines wait for the next write; the working status is rebuilt from live runs.
      const kept = [...logs, ...(this.pending.get(root) ?? [])].slice(-PENDING_LOG_LIMIT);
      this.pending.set(root, kept);
      const code = teamProblemCode(message);
      this.deps.record({
        op: "publish",
        outcome: code === "offline" ? "offline" : "failed",
        root,
        ms: this.deps.now() - started,
        code,
        message,
      });
    }
  }
}
