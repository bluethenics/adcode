/**
 * Click tracking for advertisers who report conversions.
 *
 * A card's link normally goes straight to the advertiser. For an advertiser with a live `ingest`
 * key, serve hands the app `/v1/click/<token>` instead, where the token is this serve signed with a
 * server key. Opening it:
 *
 *   1. reads the card the token names from the store and takes the destination from the card -
 *      never from the token or the query - so this can never redirect anywhere an approved card
 *      does not already point;
 *   2. when the signature holds and the serve is under a week old, records one click per serve
 *      under a random id (`c1_...`), and appends it to the destination as `adcclid`;
 *   3. otherwise, or when anything fails, still sends the person to the card's link, just without
 *      an id. A tracking fault must never cost an advertiser a visitor.
 *
 * Ownership of a click is a lookup, not a claim: a conversion counts only when its click id is a
 * row recorded for that advertiser. The signing key only decides whether a row is written, so
 * rotating it never breaks ids already handed out. Clicks bill nothing and credit nobody: the app's
 * own click receipt does that, exactly as before.
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const CLICK_PARAM = "adcclid";
/** A serve's link records a click for this long. Cards live minutes; this is generous on purpose. */
export const CLICK_LINK_TTL_MS = 7 * 86_400_000;
export const CLICK_ID = /^(c1|tc1)_[A-Za-z0-9_-]{32}$/;
const MAX_URL = 2048;
const MAX_TOKEN = 600;

export interface ServeClaim {
  serveId: string;
  campaignId: string;
  creativeId: string;
  servedAt: number;
}

/** A key for click links only, derived from a server secret so it is never the secret itself. */
export function clickSigningKey(secret: string): Buffer | null {
  const trimmed = secret.trim();
  if (trimmed.length < 16) return null;
  return createHmac("sha256", trimmed).update("adcode-advertiser-click-v1").digest();
}

const mac = (key: Buffer, payload: string): Buffer => createHmac("sha256", key).update(payload).digest().subarray(0, 16);

export function signServe(claim: ServeClaim, key: Buffer): string {
  const payload = Buffer.from(JSON.stringify([claim.serveId, claim.campaignId, claim.creativeId, Math.floor(claim.servedAt / 1000)]), "utf8").toString("base64url");
  return `${payload}.${mac(key, payload).toString("base64url")}`;
}

/** The serve a token names, and whether its signature holds. Null when it is not a token at all. */
export function readServeToken(token: string, key: Buffer | null): { claim: ServeClaim; signed: boolean } | null {
  if (token.length > MAX_TOKEN) return null;
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{22})$/.exec(token);
  if (match === null) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(Buffer.from(match[1]!, "base64url").toString("utf8")); } catch { return null; }
  if (!Array.isArray(parsed) || parsed.length !== 4) return null;
  const [serveId, campaignId, creativeId, seconds] = parsed as unknown[];
  const id = (value: unknown): value is string => typeof value === "string" && value.length >= 1 && value.length <= 128;
  if (!id(serveId) || !id(campaignId) || !id(creativeId) || typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds < 0) return null;
  let signed = false;
  if (key !== null) {
    const given = Buffer.from(match[2]!, "base64url");
    const expected = mac(key, match[1]!);
    signed = given.length === expected.length && timingSafeEqual(given, expected);
  }
  return { claim: { serveId, campaignId, creativeId, servedAt: seconds * 1000 }, signed };
}

export const trackedLink = (origin: string, token: string): string => `${origin}/v1/click/${token}`;

export const newClickId = (test: boolean): string => `${test ? "tc1" : "c1"}_${randomBytes(24).toString("base64url")}`;

/** The destination with `adcclid` set, or null when it would no longer be a URL an app accepts. */
export function withClickId(destination: string, clickId: string): string | null {
  let url: URL;
  try { url = new URL(destination); } catch { return null; }
  if (url.protocol !== "https:") return null;
  url.searchParams.set(CLICK_PARAM, clickId);
  const next = url.toString();
  return next.length <= MAX_URL ? next : null;
}

/**
 * Where the click key comes from: its own secret (ADVERTISER_CLICK_KEY) when set, else the ad
 * traffic key, else the newest ad-network key the Worker already holds - always through
 * `clickSigningKey`, so the stored secret is never used as the signing key itself. Null (no
 * tracking, links untouched) when none is configured.
 */
export function clickKeySource(explicit: (() => string) | undefined, encryptionKeys: () => readonly string[]): () => Buffer | null {
  return () => clickSigningKey(explicit?.() ?? (process.env["ADVERTISER_CLICK_KEY"]?.trim() || process.env["AD_TRAFFIC_KEY"]?.trim() || encryptionKeys()[0] || ""));
}

/** Whether an advertiser tracks clicks, cached a minute per isolate and answered "no" after 400 ms: serve has a 3 s budget. */
export function clickTrackingCache(ask: (advertiserId: string) => Promise<boolean>, now: () => number): (advertiserId: string) => Promise<boolean> {
  const seen = new Map<string, { tracks: boolean; at: number }>();
  return async (advertiserId) => {
    const cached = seen.get(advertiserId);
    if (cached !== undefined && now() - cached.at < 60_000) return cached.tracks;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tracks = await Promise.race([
      ask(advertiserId).catch(() => false),
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 400); }),
    ]).finally(() => clearTimeout(timer));
    if (seen.size > 2000) seen.clear();
    seen.set(advertiserId, { tracks, at: now() });
    return tracks;
  };
}
