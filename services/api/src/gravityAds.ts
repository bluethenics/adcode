/**
 * Gravity sponsored answers (2026-11-29): one ad under an AI reply, chosen by Gravity from the
 * last two messages of the conversation.
 *
 * Gravity's integration rules shape everything here:
 *
 * - **The key stays on the server.** `GRAVITY_API_KEY` is a Worker secret (`wrangler secret put
 *   GRAVITY_API_KEY`); the editor never sees it, and asks this route instead.
 * - **The request starts with the AI call.** The editor calls `POST /v1/gravity/ads` the moment
 *   it sends a message to the model and never waits on it before streaming the answer
 *   (apps/desktop/src/main/gravityAds.ts). The card is attached when the reply finishes.
 * - **Only registered placements.** One placement per surface where the card can appear, made
 *   in Gravity's dashboard. Any other `placement_id` is refused here, so an example id such as
 *   `main` can never be sent.
 * - **Off since 3 December 2026.** The owner chose Imprezia, ADtention and ADCode's own advertisers
 *   only, so `GRAVITY_ENABLED` is false: the route answers "no ad" at once and Gravity is never
 *   asked. The app (2.8.0 and later) then gives the card slot to the other networks without waiting.
 * - **Live when on.** `GRAVITY_PRODUCTION` is on, after Gravity approved ADCode.
 *   ADCode's administrators still get Gravity's unbilled test ads (the server passes
 *   `production: false` for them), so staff using the app never make a billable view: staff
 *   traffic on its own ads is what got ADCode's Zeekend account suspended (25 Nov 2026).
 * - **The SDK.** Gravity allows ads only through its own SDKs: `@gravity-ai/api` asks for the ad
 *   here and `@gravity-ai/react` draws it on the sponsored page.
 */
import { gravityAds as sdkGravityAds, type Ad, type GravityAdsOptions, type IncomingAdRequest, type MessageObject, type PlacementObject } from "@gravity-ai/api";

/** Gravity at all. Off: the owner turned it off on 3 Dec 2026, the same day it went live. */
export const GRAVITY_ENABLED = false;

/** Live ads while Gravity is on. Gravity approved ADCode as a publisher on 3 Dec 2026. */
export const GRAVITY_PRODUCTION = true;

/**
 * Every surface a Gravity card can appear on, and the placement made for it in Gravity's
 * dashboard (Placements page, type `below_response`). Both are a card under an AI reply.
 */
export const GRAVITY_PLACEMENTS = {
  /** The desktop app's chat, under the assistant's reply. */
  desktop: "adcode-desktop-chat-below-answer",
  /** The web version's chat (web.bluethenics.com), under the assistant's reply. */
  web: "adcode-web-chat-below-answer",
} as const;
export type GravitySurface = keyof typeof GRAVITY_PLACEMENTS;

/** One message as long as anyone needs to pick an ad from it. */
const MAX_MESSAGE_CHARS = 4_000;
/** Gravity reads the last two messages; a little slack for a client that sends one more. */
const MAX_MESSAGES = 4;
/** Ad requests per account per minute: a person sends nowhere near this many messages. */
export const GRAVITY_REQUESTS_PER_MINUTE = 12;
/** The biggest ad passed on to the page; a real one is a few kilobytes. */
const MAX_AD_BYTES = 32_000;

export interface GravityAdInput {
  readonly surface: GravitySurface;
  /** A one-way code made from the conversation's id, so Gravity can pace one conversation. */
  readonly sessionId: string;
  readonly messages: readonly MessageObject[];
  readonly os?: "windows" | "macos" | "linux" | "other";
}

/** Reads the editor's request, or null when anything about it is off. */
export function parseGravityAdInput(raw: unknown): GravityAdInput | null {
  if (typeof raw !== "object" || raw === null) return null;
  const body = raw as Record<string, unknown>;
  const surface = body["surface"];
  if (surface !== "desktop" && surface !== "web") return null;
  const sessionId = body["sessionId"];
  if (typeof sessionId !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(sessionId)) return null;
  const list = body["messages"];
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_MESSAGES) return null;
  const messages: MessageObject[] = [];
  for (const one of list) {
    if (typeof one !== "object" || one === null) return null;
    const role = (one as Record<string, unknown>)["role"];
    const content = (one as Record<string, unknown>)["content"];
    if ((role !== "user" && role !== "assistant") || typeof content !== "string") return null;
    const text = content.trim().slice(0, MAX_MESSAGE_CHARS);
    if (text !== "") messages.push({ role, content: text });
  }
  // Gravity matches on what a person asked: no user message, nothing to ask about.
  if (messages.at(-1)?.role !== "user") return null;
  const os = body["os"];
  return { surface, sessionId, messages, ...(os === "windows" || os === "macos" || os === "linux" || os === "other" ? { os } : {}) };
}

/** An ad the page can draw: plain JSON, links that are https, and a size cap. */
export function safeGravityAd(ad: Ad): Ad | null {
  if (typeof ad !== "object" || ad === null || typeof ad.adText !== "string" || ad.adText.trim() === "") return null;
  if (typeof ad.clickUrl !== "string" || !ad.clickUrl.startsWith("https://")) return null;
  if (ad.impUrl !== undefined && (typeof ad.impUrl !== "string" || !ad.impUrl.startsWith("https://"))) return null;
  let copy: Ad;
  try {
    const text = JSON.stringify(ad);
    if (text.length > MAX_AD_BYTES) return null;
    copy = JSON.parse(text) as Ad;
  } catch {
    return null;
  }
  return copy;
}

/** What the admin panel shows about Gravity: on or off, live or test, and whether the key is set. */
export interface GravityStatus {
  readonly on: boolean;
  readonly live: boolean;
  /** `GRAVITY_API_KEY` is set as a Worker secret. */
  readonly configured: boolean;
}
export const gravityStatus = (configured: boolean, on = GRAVITY_ENABLED, live = GRAVITY_PRODUCTION): GravityStatus => ({ on, live, configured });

export type GravityAdsCall = (req: IncomingAdRequest, messages: MessageObject[], placements: PlacementObject[], opts?: GravityAdsOptions) => ReturnType<typeof sdkGravityAds>;

export interface GravityDeps {
  /** The Worker secret. Absent: Gravity is not set up, and every request is answered "no ad". */
  readonly apiKey: () => string | undefined;
  /** The SDK's call; replaced in tests. */
  readonly getAds?: GravityAdsCall;
  /** Live ads for this request; false asks for test ads. Defaults to `GRAVITY_PRODUCTION`. */
  readonly production?: boolean;
  /** A one-way code for the account, so Gravity never sees the real account id. */
  readonly hashUid: (uid: string) => Promise<string>;
}

export interface GravityAdOutcome {
  readonly ads: Ad[];
  /** Gravity's HTTP status (0: not set up, a timeout or a network error), for the log only. */
  readonly status: number;
}

/**
 * Asks Gravity for the card under one reply. Never throws: a failed request is "no ad", and the
 * reply shows without one.
 *
 * `ip` is the person's own address as Cloudflare saw it (`cf-connecting-ip`), passed as the only
 * forwarded address: the SDK reads the first `x-forwarded-for` value, which a client can write.
 */
export async function requestGravityAds(deps: GravityDeps, input: GravityAdInput, who: { readonly uid: string; readonly ip: string | undefined; readonly userAgent: string | undefined }): Promise<GravityAdOutcome> {
  const apiKey = deps.apiKey()?.trim();
  if (apiKey === undefined || apiKey === "") return { ads: [], status: 0 };
  const userId = await deps.hashUid(who.uid);
  const placementId = GRAVITY_PLACEMENTS[input.surface];
  const request: IncomingAdRequest = {
    body: {
      gravity_context: {
        sessionId: input.sessionId,
        user: { id: userId },
        device: { device_type: "desktop", ...(input.os === undefined ? {} : { os: input.os }), ...(who.userAgent === undefined ? {} : { ua: who.userAgent.slice(0, 512) }) },
      },
    },
    headers: who.ip === undefined ? {} : { "x-forwarded-for": who.ip, "x-real-ip": who.ip },
  };
  const call = deps.getAds ?? sdkGravityAds;
  const result = await call(request, [...input.messages], [{ placement: "below_response", placement_id: placementId }], {
    apiKey,
    production: deps.production ?? GRAVITY_PRODUCTION,
    // The reply usually takes longer than this; a slow ad is simply left out.
    timeoutMs: 4_000,
  }).catch(() => ({ ads: [] as Ad[], status: 0 }));
  const ads = (Array.isArray(result.ads) ? result.ads : [])
    .filter((ad) => ad.placement_id === undefined || ad.placement_id === placementId)
    .map(safeGravityAd)
    .filter((ad): ad is Ad => ad !== null)
    .slice(0, 1);
  return { ads, status: result.status };
}
