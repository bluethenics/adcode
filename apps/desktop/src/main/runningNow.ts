/**
 * Running now: every chat that is working or waiting for a slot, in one list.
 *
 * Several chats can work at once - the person's own, fork chats, a Run in parallel batch - and
 * before this the only way to see them was a spinner per row in Conversations, with what each
 * was doing behind a click. This builds the rows the Running now panel draws: what each chat
 * is doing this moment, which main chat started it, the files it holds (fileClaims.ts), and
 * which are still waiting in line for a free slot.
 *
 * Pure: the run registry, the sessions and the claims are passed in.
 */
import type { ChatFileClaim } from "@adcode/ai";
import type { AiParallelTaskView, AiRunParallelInputView } from "../shared/api.ts";
import type { ReplayEvent, RunInfo } from "./chatRuns.ts";

/** The most tasks one Run in parallel may carry over IPC; the fork service has its own, lower cap. */
const MAX_IPC_TASKS = 20;

/** A Run in parallel request from a window, checked; a string says what is wrong with it. */
export function parseRunParallelInput(raw: unknown): AiRunParallelInputView | string {
  const record = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : null;
  if (record === null) return "expected a Run in parallel request";
  const sessionId = record["sessionId"];
  if (sessionId !== undefined && (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(sessionId))) return "expected a conversation id";
  const list = record["tasks"];
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_IPC_TASKS) return "expected one or more tasks";
  const tasks: AiParallelTaskView[] = [];
  for (const item of list) {
    const fields = typeof item === "object" && item !== null ? (item as Record<string, unknown>) : {};
    const title = typeof fields["title"] === "string" ? fields["title"].slice(0, 120) : "";
    const prompt = typeof fields["prompt"] === "string" ? fields["prompt"].slice(0, 20_000) : "";
    if (prompt.trim().length === 0) return "every task needs a prompt";
    const model = fields["model"];
    if (model === undefined) { tasks.push({ title, prompt }); continue; }
    const pair = typeof model === "object" && model !== null ? (model as Record<string, unknown>) : {};
    if (typeof pair["provider"] !== "string" || typeof pair["model"] !== "string" || pair["provider"].length > 64 || pair["model"].length > 200) return "expected a model as { provider, model }";
    tasks.push({ title, prompt, model: { provider: pair["provider"], model: pair["model"] } });
  }
  return {
    ...(typeof sessionId === "string" ? { sessionId } : {}),
    tasks,
    ...(record["withConversation"] === true ? { withConversation: true } : {}),
  };
}

export interface RunningChatRow {
  readonly sessionId: string;
  readonly title: string;
  /** Working now, or waiting in line for a free chat slot. */
  readonly state: "working" | "queued";
  readonly startedAt: number | null;
  /** Times it has kept going by itself after a step limit. */
  readonly continued: number;
  /** The main chat that started it, for a fork or a Run in parallel task. */
  readonly parentId: string | null;
  readonly parentTitle: string | null;
  /** The model it runs on, as "provider/model". */
  readonly model: string | null;
  /** What it is doing this moment, in a few words. */
  readonly activity: string | null;
  /** Files it is editing, which other chats may not write until it is done with them. */
  readonly files: readonly string[];
}

export interface RunningNowView {
  readonly rows: readonly RunningChatRow[];
  /** How many chats may work at once (AI > Chats working at once, or one in Review mode). */
  readonly limit: number;
}

export interface RunningSession {
  readonly id: string;
  readonly title: string;
  readonly parentId?: string;
  readonly model?: { readonly provider: string; readonly model: string };
}

function shortPath(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/").filter((part) => part.length > 0);
  return parts.length <= 2 ? parts.join("/") : `…/${parts.slice(-2).join("/")}`;
}

function oneLine(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
}

/** What a tool call is doing, the way a person would say it. */
export function describeToolCall(name: string, input: Readonly<Record<string, unknown>>): string {
  const field = (key: string): string | null => (typeof input[key] === "string" && String(input[key]).trim().length > 0 ? String(input[key]) : null);
  const path = field("path");
  switch (name) {
    case "edit_file":
    case "propose_edit": return path === null ? "Editing a file" : `Editing ${shortPath(path)}`;
    case "read_file": return path === null ? "Reading a file" : `Reading ${shortPath(path)}`;
    case "delete_file": return path === null ? "Deleting a file" : `Deleting ${shortPath(path)}`;
    case "move_file": return `Moving ${shortPath(field("from") ?? "a file")}`;
    case "run_command": return `Running ${oneLine(field("command") ?? "a command", 48)}`;
    case "search":
    case "glob_files":
    case "list_files": return "Looking through the project";
    case "fork_chats": return "Starting fork chats";
    case "wait_for_chat_forks": return "Waiting for its fork chats";
    case "delegate_task": return "Working with helpers";
    case "fetch_url":
    case "adcode_browser": return "Looking something up on the web";
    case "ask_user": return "Waiting for your answer";
    default: return `Using ${name.replace(/_/g, " ")}`;
  }
}

/** The latest thing a running turn did, from the events its timeline replays. */
export function activityOf(events: readonly ReplayEvent[]): string | null {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]!;
    if (event.kind === "tool-call") {
      const call = event["call"] as { readonly name?: unknown; readonly input?: unknown } | undefined;
      if (call !== undefined && typeof call.name === "string") {
        const input = typeof call.input === "object" && call.input !== null ? (call.input as Record<string, unknown>) : {};
        return describeToolCall(call.name, input);
      }
    }
    if (event.kind === "text") return "Writing its reply";
    if (event.kind === "thinking") return "Thinking";
    if (event.kind === "compacting") return "Making room in the conversation";
  }
  return null;
}

/** The Running now rows: working chats first, oldest first, then the ones waiting in line. */
export function runningNowView(input: {
  readonly runs: readonly RunInfo[];
  /** Chats waiting for a free slot, by id. */
  readonly queued: readonly string[];
  readonly sessions: readonly RunningSession[];
  readonly claims: readonly ChatFileClaim[];
  readonly replay: (sessionId: string) => readonly ReplayEvent[];
  readonly limit: number;
}): RunningNowView {
  const byId = new Map(input.sessions.map((session) => [session.id, session]));
  const row = (sessionId: string, title: string, state: RunningChatRow["state"], startedAt: number | null, continued: number): RunningChatRow => {
    const session = byId.get(sessionId);
    const parentId = session?.parentId ?? null;
    return {
      sessionId,
      title: session?.title ?? title,
      state,
      startedAt,
      continued,
      parentId,
      parentTitle: parentId === null ? null : byId.get(parentId)?.title ?? null,
      model: session?.model === undefined ? null : `${session.model.provider}/${session.model.model}`,
      activity: state === "queued" ? "Waiting for a free chat slot" : activityOf(input.replay(sessionId)),
      files: input.claims.filter((claim) => claim.owner.id === sessionId).map((claim) => claim.path),
    };
  };
  const working = [...input.runs]
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((run) => row(run.sessionId, run.title, "working", run.startedAt, run.continued));
  const running = new Set(input.runs.map((run) => run.sessionId));
  const waiting = input.queued
    .filter((id) => !running.has(id))
    .map((id) => row(id, byId.get(id)?.title ?? "Chat", "queued", null, 0));
  return { rows: [...working, ...waiting], limit: Math.max(1, input.limit) };
}
