/**
 * ADtention's sponsor line in the chat's working row: the editor's side (2026-11-29).
 *
 * ADtention sells one line of plain text for an app's wait states, and the chat's "Thinking"
 * row is ADCode's. So when a person sends a message, `ai.ts` notes it here (`noteMessage`) and
 * tells the chat; the chat, which knows whether the row is on screen and whether another ad has
 * the floor, then asks for the line (`lineFor`) - or does not, and nothing is asked at all.
 *
 * Nothing from the conversation leaves the machine for this. The category is chosen here, with
 * the SDK's own `classify()` over the message and `classifyFiles()` over the names of the
 * project's top-level files, and only that one word goes to ADCode's server
 * (services/api/src/adtentionAds.ts), which alone holds the publisher id. The line's link is kept
 * here too, so the window can only ask to open a line ADtention served, never an address of its
 * own choosing.
 *
 * No Electron here, so the rules are tested without launching anything.
 */
import { classify, classifyFiles, type Category } from "@adtention/sdk";

/** The server gives ADtention four seconds; a little more for the round trip to ADCode. */
export const ADTENTION_CLIENT_TIMEOUT_MS = 6_000;
/** A message noted this long ago is no longer a turn anybody is waiting on. */
const MESSAGE_TTL_MS = 120_000;

export type AdtentionSurface = "desktop" | "web";

/** The line as the window may show it: text, and whether it opens anything. Never the link itself. */
export type { AdtentionLineView } from "../shared/api.ts";
import type { AdtentionLineView } from "../shared/api.ts";

/**
 * The category for one message: from the words when they say enough (the SDK needs three
 * keyword hits before it calls text anything but `general`), else from the project's files, else
 * `general`, which ADtention always fills from broad campaigns.
 */
export function adtentionCategory(message: string, fileNames: readonly string[]): Category {
  const byWords = classify(message.slice(0, 4_000));
  if (byWords !== "general") return byWords;
  return classifyFiles(fileNames.slice(0, 500));
}

export interface AdtentionClientDeps {
  readonly apiBaseUrl: () => string;
  /** The account's token, or null when there is no account yet: then nothing is asked. */
  readonly token: () => Promise<string | null>;
  readonly fetch: typeof fetch;
  readonly surface: AdtentionSurface;
  readonly timeoutMs?: number;
}

interface ServedLine { readonly text: string; readonly clickUrl: string | null; readonly impressionId: string; readonly test: boolean }

/** Reads the server's answer: one line of text, an https link or none, an id of a known shape. */
export function readAdtentionLine(body: unknown): ServedLine | null {
  const line = typeof body === "object" && body !== null ? (body as { line?: unknown }).line : null;
  if (typeof line !== "object" || line === null || Array.isArray(line)) return null;
  const value = line as Record<string, unknown>;
  const text = typeof value["text"] === "string" ? value["text"].replace(/\s+/g, " ").trim().slice(0, 180) : "";
  const impressionId = value["impressionId"];
  if (text === "" || typeof impressionId !== "string" || !/^[A-Za-z0-9_-]{4,52}$/.test(impressionId)) return null;
  const link = value["clickUrl"];
  const clickUrl = typeof link === "string" && link.startsWith("https://") ? link : null;
  return { text, clickUrl, impressionId, test: value["test"] === true };
}

/**
 * The messages waiting for a line, and the links of lines shown. One line per message a person
 * sent: `take` hands the message over once, so a retry or a second ask of the same turn asks
 * nothing.
 */
export function createAdtentionLines(now: () => number = Date.now): {
  noteMessage(sessionId: string, text: string, root: string | null): void;
  take(sessionId: string): { text: string; root: string | null } | null;
  remember(line: ServedLine): AdtentionLineView;
  linkFor(impressionId: string): string | null;
} {
  const waiting = new Map<string, { text: string; root: string | null; at: number }>();
  const links = new Map<string, string>();
  return {
    noteMessage(sessionId, text, root) {
      if (text.trim() === "") return;
      waiting.delete(sessionId);
      waiting.set(sessionId, { text, root, at: now() });
      if (waiting.size > 50) waiting.delete(waiting.keys().next().value!);
    },
    take(sessionId) {
      const entry = waiting.get(sessionId);
      waiting.delete(sessionId);
      if (entry === undefined || now() - entry.at > MESSAGE_TTL_MS) return null;
      return { text: entry.text, root: entry.root };
    },
    remember(line) {
      if (line.clickUrl !== null && !line.test) {
        links.set(line.impressionId, line.clickUrl);
        if (links.size > 20) links.delete(links.keys().next().value!);
      }
      return { text: line.text, impressionId: line.impressionId, test: line.test, opens: line.clickUrl !== null && !line.test };
    },
    linkFor(impressionId) {
      return links.get(impressionId) ?? null;
    },
  };
}

/** Asks ADCode's server for one line in this category. Never throws; anything that goes wrong is no line. */
export async function requestAdtentionLine(deps: AdtentionClientDeps, category: Category): Promise<ServedLine | null> {
  try {
    const token = await deps.token();
    if (token === null) return null;
    const response = await deps.fetch(`${deps.apiBaseUrl()}/adtention/line`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ surface: deps.surface, category }),
      signal: AbortSignal.timeout(deps.timeoutMs ?? ADTENTION_CLIENT_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return readAdtentionLine(await response.json());
  } catch {
    return null;
  }
}

/** Tells ADCode's server a line was clicked, for the admin's click counts. Counts only; never throws. */
export async function reportAdtentionClick(deps: Pick<AdtentionClientDeps, "apiBaseUrl" | "fetch">, impressionId: string): Promise<void> {
  try {
    await deps.fetch(`${deps.apiBaseUrl()}/sponsored/clicks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ cardId: impressionId, network: "adtention", layout: "working" }),
      signal: AbortSignal.timeout(5_000),
    });
  } catch {
    // A click that could not be counted is still the person's click; the link opened.
  }
}
