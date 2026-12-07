/**
 * Advertiser API keys: minted on /portal/settings, used as `Authorization: Bearer adcadv_...`.
 *
 * - The secret is 32 random bytes. Only its SHA-256 is stored; a key with that much entropy needs
 *   no slow hash, and a lookup by hash means the secret is never compared byte by byte in a query.
 *   The stored hash is still compared to the computed one in constant time before it counts.
 * - A key acts as the owner who minted it, on the advertiser account they owned then. It stops the
 *   moment they no longer own that account, the account is suspended, or their sign-in is banned or
 *   deleted - whichever comes first - and a revoked or unknown key reads exactly like a wrong one.
 * - Scopes are `read`, `manage` and `ingest`. None implies another, and no scope can mint or revoke
 *   keys, top up the balance or touch how anybody pays: those routes do not exist under the API.
 * - `adcadv_test_` keys only report conversions on test clicks; every live route refuses them.
 *
 * Keys are never logged. Nothing here writes one anywhere but the response that shows it once.
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { API_SCOPES, isApiScope, type AdvertiserApiStore, type ApiKeyMode, type ApiKeyRecord, type ApiScope } from "./advertiserApiStore.ts";
import type { AdvertiserRecord, Store } from "./store.ts";

export const LIVE_PREFIX = "adcadv_";
export const TEST_PREFIX = "adcadv_test_";
/** 32 random bytes, base64url: 43 characters. */
const SECRET = /^[A-Za-z0-9_-]{43}$/;
/** Active keys an advertiser may hold at once. */
export const MAX_ACTIVE_KEYS = 20;
export const KEY_NAME_MAX = 60;
/** Requests per key per minute, every route and MCP together. */
export const REQUESTS_PER_MINUTE = 120;
const WINDOW_MS = 60_000;

export const sha256Hex = (value: string): string => createHash("sha256").update(value, "utf8").digest("hex");

/** Whether a bearer value is shaped like an advertiser key at all (live or test). */
export const looksLikeApiKey = (token: string): boolean => token.startsWith(LIVE_PREFIX);

export interface MintedKey {
  /** The whole secret. Shown once, in the response to the owner who asked; never stored. */
  secret: string;
  record: ApiKeyRecord;
}

export function mintKey(input: { advertiserId: string; ownerUid: string; name: string; scopes: ApiScope[]; mode: ApiKeyMode; now: number }): MintedKey {
  const body = randomBytes(32).toString("base64url");
  const prefix = input.mode === "test" ? TEST_PREFIX : LIVE_PREFIX;
  const secret = prefix + body;
  return {
    secret,
    record: {
      keyId: `ak_${randomBytes(12).toString("hex")}`,
      advertiserId: input.advertiserId,
      ownerUid: input.ownerUid,
      name: input.name,
      displayPrefix: `${prefix}${body.slice(0, 4)}`,
      tokenHash: sha256Hex(secret),
      scopes: API_SCOPES.filter((scope) => input.scopes.includes(scope)),
      mode: input.mode,
      createdAt: input.now,
      lastUsedAt: null,
      revokedAt: null,
    },
  };
}

/** What `POST /v1/portal/api-keys` accepts: a name, one to three scopes, live or test. */
export function parseNewKey(raw: unknown): { name: string; scopes: ApiScope[]; mode: ApiKeyMode } | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const fields = raw as Record<string, unknown>;
  const name = typeof fields["name"] === "string" ? fields["name"].trim() : "";
  if (name.length === 0 || name.length > KEY_NAME_MAX || /[\u0000-\u001f\u007f]/.test(name)) return null;
  const scopes = fields["scopes"];
  if (!Array.isArray(scopes) || scopes.length === 0 || scopes.length > API_SCOPES.length || !scopes.every(isApiScope)) return null;
  if (new Set(scopes).size !== scopes.length) return null;
  const mode = fields["mode"] ?? "live";
  if (mode !== "live" && mode !== "test") return null;
  return { name, scopes: scopes as ApiScope[], mode };
}

/** What the key list shows. Never the hash, never the secret. */
export interface KeyView {
  keyId: string;
  name: string;
  prefix: string;
  scopes: ApiScope[];
  mode: ApiKeyMode;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export const keyView = (key: ApiKeyRecord): KeyView => ({
  keyId: key.keyId,
  name: key.name,
  prefix: key.displayPrefix,
  scopes: [...key.scopes],
  mode: key.mode,
  createdAt: key.createdAt,
  lastUsedAt: key.lastUsedAt,
  revokedAt: key.revokedAt,
});

export interface KeyPrincipal {
  key: ApiKeyRecord;
  advertiser: AdvertiserRecord;
}

export type KeyFailure =
  /** No key, a malformed one, an unknown one or a revoked one: indistinguishable on purpose. */
  | { status: 401; error: "unauthorized"; message: string }
  /** The advertiser account is suspended, or the key's owner no longer stands behind it. */
  | { status: 403; error: "account_unavailable"; message: string };

const UNAUTHORIZED: KeyFailure = { status: 401, error: "unauthorized", message: "Send a valid advertiser API key as Authorization: Bearer adcadv_..." };

/** The key behind a bearer header, still valid, with the account it acts for. */
export async function authenticateKey(store: Store, api: AdvertiserApiStore, header: string | null, now: number): Promise<{ ok: true; principal: KeyPrincipal } | { ok: false; failure: KeyFailure }> {
  const match = header === null ? null : /^Bearer ([^\s]+)$/.exec(header.trim());
  const token = match?.[1] ?? "";
  const body = token.startsWith(TEST_PREFIX) ? token.slice(TEST_PREFIX.length) : token.startsWith(LIVE_PREFIX) ? token.slice(LIVE_PREFIX.length) : null;
  if (body === null || !SECRET.test(body)) return { ok: false, failure: UNAUTHORIZED };

  const hash = sha256Hex(token);
  const key = await api.keyByHash(hash);
  if (key === null || key.revokedAt !== null) return { ok: false, failure: UNAUTHORIZED };
  // The lookup already matched; this makes the match itself constant-time, whatever the database did.
  const stored = Buffer.from(key.tokenHash, "hex");
  const computed = Buffer.from(hash, "hex");
  if (stored.length !== computed.length || !timingSafeEqual(stored, computed)) return { ok: false, failure: UNAUTHORIZED };
  // The prefix is part of the secret, so this cannot differ for a real key; checked anyway.
  if ((key.mode === "test") !== token.startsWith(TEST_PREFIX)) return { ok: false, failure: UNAUTHORIZED };

  const [advertiser, owned, owner] = await Promise.all([
    store.getAdvertiser(key.advertiserId),
    store.advertiserForOwner(key.ownerUid),
    store.getUser(key.ownerUid),
  ]);
  if (advertiser === null) return { ok: false, failure: UNAUTHORIZED };
  if (advertiser.status !== "active" || !advertiser.ownerUids.includes(key.ownerUid) || owned?.advertiserId !== advertiser.advertiserId || owner?.status !== "active") {
    return { ok: false, failure: { status: 403, error: "account_unavailable", message: "This key's advertiser account is suspended, or the person who made the key no longer owns it." } };
  }
  await api.touchKey(key.keyId, now).catch(() => undefined);
  return { ok: true, principal: { key, advertiser } };
}

/** Counts this request against the key's minute. Null when allowed, else the seconds to wait. */
export async function rateLimited(store: Store, keyId: string, now: number): Promise<number | null> {
  const windowStart = Math.floor(now / WINDOW_MS) * WINDOW_MS;
  const count = await store.bumpRequestCount(`advkey:${keyId}`, windowStart);
  if (count <= REQUESTS_PER_MINUTE) return null;
  return Math.max(1, Math.ceil((windowStart + WINDOW_MS - now) / 1000));
}
