/**
 * Gravity's card under an AI reply: the editor's side (2026-11-29).
 *
 * Gravity asks that the ad request start on the server at the same moment as the model call,
 * and that the answer never wait for it. So when a person sends a message, `ai.ts` calls
 * `startGravityAd` right beside the model call and carries on; ADCode's server
 * (services/api/src/gravityAds.ts) asks Gravity with the key only it holds. Whatever comes back
 * goes to the chat as a `gravity-ad` event, and the chat shows it in the sponsor strip once the
 * reply has finished - or asks Zeekend and Imprezia as before when there is none.
 *
 * What leaves the machine, only while sponsored cards are on: the message the person typed, the
 * assistant's previous reply (Gravity reads the last two messages), a one-way code made from the
 * conversation's id, and the operating system's name. Nothing from the project.
 *
 * No Electron here, so the rules are tested without launching anything.
 */
import { createHash } from "node:crypto";

/** One message as long as anyone needs to pick an ad from it (the server clips to the same). */
const MAX_CHARS = 4_000;
/** The server gives Gravity four seconds; a little more for the round trip to ADCode. */
export const GRAVITY_CLIENT_TIMEOUT_MS = 6_000;

export type GravitySurface = "desktop" | "web";
export type GravityOs = "windows" | "macos" | "linux" | "other";
export type GravityAd = Record<string, unknown>;

export interface GravityClientDeps {
  readonly apiBaseUrl: () => string;
  /** The account's token, or null when there is no account yet: then nothing is asked. */
  readonly token: () => Promise<string | null>;
  readonly fetch: typeof fetch;
  /** Sponsored cards on, ads on, frequency not Off - read when each message is sent. */
  readonly enabled: () => boolean;
  readonly surface: GravitySurface;
  readonly os: GravityOs;
  readonly timeoutMs?: number;
}

/** The operating system as Gravity names it. */
export function gravityOs(platform: string): GravityOs {
  return platform === "win32" ? "windows" : platform === "darwin" ? "macos" : platform === "linux" ? "linux" : "other";
}

/** A one-way code for the conversation: the same on every turn, and never the id itself. */
export function gravitySessionId(conversationId: string): string {
  return `gc_${createHash("sha256").update(`gravity-conversation:${conversationId}`).digest("base64url").slice(0, 32)}`;
}

/** The last two messages, as Gravity reads them: the assistant's previous reply, then the new message. */
export function gravityMessages(previousReply: string | null, ask: string): { role: "user" | "assistant"; content: string }[] {
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  const reply = previousReply?.trim() ?? "";
  if (reply !== "") messages.push({ role: "assistant", content: reply.slice(0, MAX_CHARS) });
  messages.push({ role: "user", content: ask.trim().slice(0, MAX_CHARS) });
  return messages;
}

/**
 * Asks ADCode's server for this message's Gravity card. Never throws and never waits longer
 * than its timeout: anything that goes wrong is simply no card. Null without asking when
 * sponsored cards are off, there is no account, or there is nothing a person typed.
 */
export async function requestGravityAd(deps: GravityClientDeps, conversationId: string, previousReply: string | null, ask: string): Promise<GravityAd | null> {
  try {
    if (!deps.enabled() || ask.trim() === "") return null;
    const token = await deps.token();
    if (token === null) return null;
    const response = await deps.fetch(`${deps.apiBaseUrl()}/gravity/ads`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ surface: deps.surface, sessionId: gravitySessionId(conversationId), os: deps.os, messages: gravityMessages(previousReply, ask) }),
      signal: AbortSignal.timeout(deps.timeoutMs ?? GRAVITY_CLIENT_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { ads?: unknown };
    const ad = Array.isArray(body.ads) ? body.ads[0] : undefined;
    if (typeof ad !== "object" || ad === null || Array.isArray(ad)) return null;
    const record = ad as GravityAd;
    // The page links only through Gravity's click tracking, over https.
    if (typeof record["adText"] !== "string" || typeof record["clickUrl"] !== "string" || !record["clickUrl"].startsWith("https://")) return null;
    return record;
  } catch {
    return null;
  }
}
