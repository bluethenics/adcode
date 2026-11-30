import { existsSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cliPaths, ensureDir } from "../util/paths.ts";
import { titleFrom } from "../util/format.ts";
import type { Message } from "../../../../packages/ai/src/types.ts";
import type { SavedToolPart } from "../agent/turn.ts";

/**
 * Conversations that survive the terminal.
 *
 * One JSON file per conversation, written atomically. The directory is the index: a saved
 * session is a file, deleting one is deleting a file, and there is no second list to fall
 * out of step with the first.
 */

export interface ChatMessageRecord {
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly at: number;
  readonly provider?: string;
  readonly model?: string;
  readonly includedRequestId?: string;
  /** Optional provider reasoning, kept so a resumed transcript still shows the work. */
  readonly thinking?: string;
  readonly thinkingMs?: number;
  /** The tool rows an agent turn drew, so a resumed transcript shows the work. */
  readonly tools?: readonly SavedToolPart[];
  /** Which agent answered: build or plan. */
  readonly agent?: "build" | "plan";
  readonly usage?: { readonly input: number; readonly output: number };
}

export interface SessionUsage {
  readonly input: number;
  readonly output: number;
  readonly cached: number;
  readonly requests: number;
}

export interface ChatSession {
  readonly id: string;
  readonly title: string;
  readonly createdAt: number;
  readonly updatedAt: number;
  readonly messages: readonly ChatMessageRecord[];
  readonly provider: string | null;
  readonly model: string | null;
  /**
   * The agent's own history - tool calls and results included - so a resumed conversation
   * carries on exactly where it stopped. Absent for chats saved before the agent.
   */
  readonly history?: readonly Message[];
  /** The folder the conversation worked in. */
  readonly cwd?: string;
  /** The conversation this one was forked from. */
  readonly parentId?: string;
  readonly usage?: SessionUsage;
}

const ID_PATTERN = /^s-[a-z0-9-]{6,80}$/;

export function isSessionId(value: string): boolean {
  return ID_PATTERN.test(value);
}

function sessionDir(): string {
  return ensureDir(cliPaths.sessions());
}

function sessionPath(id: string): string {
  return join(sessionDir(), `${id}.json`);
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function parseMessage(raw: unknown): ChatMessageRecord | null {
  const entry = record(raw);
  if (entry["role"] !== "user" && entry["role"] !== "assistant") return null;
  if (typeof entry["text"] !== "string") return null;
  if (typeof entry["at"] !== "number" || !Number.isFinite(entry["at"])) return null;
  return {
    role: entry["role"],
    text: entry["text"],
    at: entry["at"],
    ...(typeof entry["provider"] === "string" ? { provider: entry["provider"] } : {}),
    ...(typeof entry["model"] === "string" ? { model: entry["model"] } : {}),
    ...(typeof entry["includedRequestId"] === "string" ? { includedRequestId: entry["includedRequestId"] } : {}),
    ...(typeof entry["thinking"] === "string" && entry["thinking"].trim().length > 0 ? { thinking: entry["thinking"] } : {}),
    ...(typeof entry["thinkingMs"] === "number" && Number.isFinite(entry["thinkingMs"]) && entry["thinkingMs"] > 0
      ? { thinkingMs: entry["thinkingMs"] }
      : {}),
    ...(Array.isArray(entry["tools"]) ? { tools: entry["tools"].filter(isSavedTool) } : {}),
    ...(entry["agent"] === "build" || entry["agent"] === "plan" ? { agent: entry["agent"] } : {}),
    ...(isUsagePair(entry["usage"]) ? { usage: entry["usage"] } : {}),
  };
}

function isSavedTool(value: unknown): value is SavedToolPart {
  const entry = record(value);
  return typeof entry["verb"] === "string" && typeof entry["target"] === "string" && typeof entry["status"] === "string";
}

function isUsagePair(value: unknown): value is { input: number; output: number } {
  const entry = record(value);
  return typeof entry["input"] === "number" && typeof entry["output"] === "number";
}

function isMessage(value: unknown): value is Message {
  const entry = record(value);
  return (entry["role"] === "user" || entry["role"] === "assistant") && Array.isArray(entry["content"]);
}

function parseUsage(value: unknown): SessionUsage | null {
  const entry = record(value);
  const number = (key: string): number => (typeof entry[key] === "number" && Number.isFinite(entry[key]) ? (entry[key] as number) : 0);
  if (typeof entry["input"] !== "number") return null;
  return { input: number("input"), output: number("output"), cached: number("cached"), requests: number("requests") };
}

export function parseSession(raw: unknown): ChatSession | null {
  const entry = record(raw);
  const id = typeof entry["id"] === "string" ? entry["id"] : "";
  if (!isSessionId(id)) return null;
  const messages = Array.isArray(entry["messages"])
    ? entry["messages"].map(parseMessage).filter((message): message is ChatMessageRecord => message !== null)
    : [];
  const createdAt = typeof entry["createdAt"] === "number" ? entry["createdAt"] : Date.now();
  return {
    id,
    title: typeof entry["title"] === "string" && entry["title"].length > 0 ? entry["title"] : "New conversation",
    createdAt,
    updatedAt: typeof entry["updatedAt"] === "number" ? entry["updatedAt"] : createdAt,
    messages,
    provider: typeof entry["provider"] === "string" ? entry["provider"] : null,
    model: typeof entry["model"] === "string" ? entry["model"] : null,
    ...(Array.isArray(entry["history"]) && entry["history"].every(isMessage) ? { history: entry["history"] as Message[] } : {}),
    ...(typeof entry["cwd"] === "string" ? { cwd: entry["cwd"] } : {}),
    ...(typeof entry["parentId"] === "string" && isSessionId(entry["parentId"]) ? { parentId: entry["parentId"] } : {}),
    ...(parseUsage(entry["usage"]) === null ? {} : { usage: parseUsage(entry["usage"])! }),
  };
}

export function readSession(id: string): ChatSession | null {
  if (!isSessionId(id)) return null;
  try {
    return parseSession(JSON.parse(readFileSync(sessionPath(id), "utf8")) as unknown);
  } catch {
    return null;
  }
}

export function listSessions(): ChatSession[] {
  let names: string[] = [];
  try {
    names = readdirSync(sessionDir()).filter((name) => name.endsWith(".json"));
  } catch {
    return [];
  }
  const sessions: ChatSession[] = [];
  for (const name of names) {
    const session = readSession(name.slice(0, -".json".length));
    if (session !== null) sessions.push(session);
  }
  return sessions.sort((a, b) => b.updatedAt - a.updatedAt);
}

export function latestSession(): ChatSession | null {
  return listSessions()[0] ?? null;
}

export type SessionLookup =
  | { readonly session: ChatSession }
  | { readonly error: "missing" | "ambiguous"; readonly matches: readonly ChatSession[] };

/**
 * Find a saved conversation the way a person refers to one: its full id, `latest`
 * (or `last`), its number in `adcode sessions` (1 is the newest), or the start of its id.
 * Ids are long; nobody should have to paste `s-mvtjvgy6-1-fim1v` to reopen yesterday.
 */
export function findSession(reference: string): SessionLookup {
  const ref = reference.trim().toLowerCase();
  if (isSessionId(ref)) {
    const exact = readSession(ref);
    if (exact !== null) return { session: exact };
  }
  const all = listSessions();
  if (ref === "latest" || ref === "last" || ref === "newest") {
    const newest = all[0];
    return newest === undefined ? { error: "missing", matches: [] } : { session: newest };
  }
  if (/^\d{1,4}$/.test(ref)) {
    const picked = all[Number(ref) - 1];
    return picked === undefined ? { error: "missing", matches: [] } : { session: picked };
  }
  if (ref.length < 3) return { error: "missing", matches: [] };
  const prefix = ref.startsWith("s-") ? ref : `s-${ref}`;
  const matches = all.filter((session) => session.id.startsWith(prefix));
  if (matches.length === 1) return { session: matches[0]! };
  return { error: matches.length === 0 ? "missing" : "ambiguous", matches };
}

let counter = 0;

export function newSessionId(): string {
  counter += 1;
  return `s-${Date.now().toString(36)}-${counter.toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createSession(provider: string | null = null, model: string | null = null): ChatSession {
  const now = Date.now();
  return {
    id: newSessionId(),
    title: "New conversation",
    createdAt: now,
    updatedAt: now,
    messages: [],
    provider,
    model,
  };
}

export function withMessage(session: ChatSession, message: ChatMessageRecord): ChatSession {
  const messages = [...session.messages, message];
  const firstUser = messages.find((entry) => entry.role === "user");
  return {
    ...session,
    title: session.title === "New conversation" && firstUser !== undefined ? titleFrom(firstUser.text) : session.title,
    messages,
    updatedAt: Math.max(session.updatedAt, message.at),
  };
}

export function saveSession(session: ChatSession): ChatSession {
  const path = sessionPath(session.id);
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(session, null, 2)}\n`, "utf8");
  renameSync(temporary, path);
  return session;
}

export function deleteSession(id: string): boolean {
  if (!isSessionId(id)) return false;
  const path = sessionPath(id);
  if (!existsSync(path)) return false;
  try {
    unlinkSync(path);
    return true;
  } catch {
    return false;
  }
}

export function renameSession(id: string, title: string): ChatSession | null {
  const session = readSession(id);
  if (session === null) return null;
  const next = { ...session, title: title.trim().length > 0 ? title.trim() : session.title, updatedAt: Date.now() };
  return saveSession(next);
}

export function exportSession(id: string): string | null {
  const session = readSession(id);
  if (session === null) return null;
  const lines = [`# ${session.title}`, ""];
  for (const message of session.messages) {
    lines.push(`## ${message.role === "user" ? "You" : "ADCode"}`, "");
    for (const tool of message.tools ?? []) lines.push(`- ${tool.verb} ${tool.target}${tool.summary.length > 0 ? ` (${tool.summary})` : ""}`);
    if ((message.tools ?? []).length > 0) lines.push("");
    lines.push(message.text, "");
  }
  return lines.join("\n");
}

/** A copy of a conversation to carry on separately: same history, new id, linked to its parent. */
export function forkSession(session: ChatSession): ChatSession {
  const now = Date.now();
  return {
    ...session,
    id: newSessionId(),
    title: `${session.title} (fork)`.slice(0, 80),
    createdAt: now,
    updatedAt: now,
    parentId: session.id,
  };
}

/** A session from another machine's `adcode session export --json`, given a fresh id if taken. */
export function importSession(raw: unknown): ChatSession | null {
  const entry = record(raw);
  const candidate = parseSession({ ...entry, id: isSessionId(String(entry["id"] ?? "")) ? entry["id"] : newSessionId() });
  if (candidate === null) return null;
  return readSession(candidate.id) === null ? candidate : { ...candidate, id: newSessionId() };
}

export function addUsage(session: ChatSession, usage: { input: number; output: number; cached: number; requests: number }): ChatSession {
  const before = session.usage ?? { input: 0, output: 0, cached: 0, requests: 0 };
  return {
    ...session,
    usage: {
      input: before.input + usage.input,
      output: before.output + usage.output,
      cached: before.cached + usage.cached,
      requests: before.requests + usage.requests,
    },
  };
}
