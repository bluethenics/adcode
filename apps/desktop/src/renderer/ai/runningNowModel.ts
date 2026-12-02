/**
 * Running now, as rows: every agent working or waiting, wherever it was started.
 *
 * Chats (your own, fork chats, Run in parallel tasks) come from the main process with what
 * each is doing and the files it holds; Agents board runs come from the board. One list, one
 * set of buttons - Open, Message, Stop - so "what are my agents doing?" has one answer.
 * Pure, so every row a person can see is tested without a window.
 */
import type { AiRunningChatView, AiRunningNowView, AiTeamView } from "../../shared/api.ts";

export interface RunningRow {
  /** `chat:<session id>` or `board:<run id>`. */
  readonly key: string;
  readonly kind: "chat" | "board";
  readonly id: string;
  readonly title: string;
  /** "Working", "Waiting for a slot", or the board run's state. */
  readonly state: string;
  readonly waiting: boolean;
  /** Small line under the title: who started it, its model, how long it has run. */
  readonly meta: string;
  readonly activity: string | null;
  readonly files: readonly string[];
  /** Board runs are messaged through their own page; chats here. */
  readonly canMessage: boolean;
}

export interface RunningSummary {
  readonly rows: readonly RunningRow[];
  /** "3 of 4 chats working · 1 waiting · 1 board run". */
  readonly headline: string;
  readonly empty: boolean;
}

/** "45s", "12m", "1h 5m". */
export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${String(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${String(minutes)}m`;
  return `${String(Math.floor(minutes / 60))}h ${String(minutes % 60)}m`;
}

function chatRow(row: AiRunningChatView, now: number): RunningRow {
  const meta = [
    row.parentTitle === null ? null : `from ${row.parentTitle}`,
    row.model === null ? null : row.model.split("/").slice(1).join("/") || row.model,
    row.startedAt === null ? null : elapsed(now - row.startedAt),
    row.continued > 0 ? `kept going ${String(row.continued)}×` : null,
  ].filter((part): part is string => part !== null);
  return {
    key: `chat:${row.sessionId}`,
    kind: "chat",
    id: row.sessionId,
    title: row.title,
    state: row.state === "queued" ? "Waiting for a slot" : "Working",
    waiting: row.state === "queued",
    meta: meta.join(" · "),
    activity: row.activity,
    files: row.files,
    canMessage: true,
  };
}

const BOARD_LIVE = new Set(["preparing", "running"]);

function boardRow(run: AiTeamView, now: number): RunningRow {
  const latest = Object.values(run.activity).sort((a, b) => b.at - a.at)[0];
  const meta = [
    run.kind === "solo" ? "Agents board" : `Agents board · team of ${String(run.roles.length)}`,
    run.group === null ? null : "race",
    elapsed(now - (run.confirmedAt ?? run.createdAt)),
  ].filter((part): part is string => part !== null);
  return {
    key: `board:${run.id}`,
    kind: "board",
    id: run.id,
    title: run.prompt.replace(/\s+/g, " ").trim().slice(0, 120) || "Board run",
    state: run.state === "preparing" ? "Preparing" : "Working",
    waiting: false,
    meta: meta.join(" · "),
    activity: latest?.text ?? null,
    files: run.touchedPaths,
    canMessage: false,
  };
}

export function runningSummary(chats: AiRunningNowView, board: readonly AiTeamView[], now: number): RunningSummary {
  const live = board.filter((run) => BOARD_LIVE.has(run.state));
  const rows = [...chats.rows.map((row) => chatRow(row, now)), ...live.map((run) => boardRow(run, now))];
  const working = chats.rows.filter((row) => row.state === "working").length;
  const waiting = chats.rows.length - working;
  const parts = [
    `${String(working)} of ${String(chats.limit)} chat${chats.limit === 1 ? "" : "s"} working`,
    waiting === 0 ? null : `${String(waiting)} waiting`,
    live.length === 0 ? null : `${String(live.length)} board run${live.length === 1 ? "" : "s"}`,
  ].filter((part): part is string => part !== null);
  return { rows, headline: parts.join(" · "), empty: rows.length === 0 };
}
