/**
 * The advertiser API over HTTP (2026-12-06), answered before the main router like the admin console:
 *
 *   /v1/portal/api-keys[...]     the owner's key list, minting and revoking. A signed-in website
 *                                session only: an API key here is refused, so no key mints keys.
 *   /v1/click/<token>            the click redirect (advertiserClicks.ts). Public, like any link.
 *   /v1/advertiser-api/...       the API itself, `Authorization: Bearer adcadv_...`: account and
 *                                billing (read-only), campaigns and cards, delivery and conversion
 *                                reports (JSON or CSV), conversions in, and MCP at /mcp.
 *
 * Every API request is, in order: a key that exists, is unrevoked and still stands for an owner of
 * an active account (else 401/403); within 120 requests a minute for that key (else 429 with
 * Retry-After); a test key only on the test routes (else 403 test_mode_key); the one scope the
 * route needs (else 403 insufficient_scope); and then the object belonging to that account (else
 * 404, exactly as if it did not exist). No CORS headers: a key belongs on a server, and a browser
 * page that tries to use one is refused by the browser before anything is sent.
 */
import { authenticate, type TokenVerifier } from "./auth.ts";
import { corsHeaders } from "./cors.ts";
import { toCsv } from "./csv.ts";
import { MAX_ACTIVE_KEYS, REQUESTS_PER_MINUTE, authenticateKey, keyView, looksLikeApiKey, mintKey, parseNewKey, rateLimited } from "./advertiserApiKeys.ts";
import { CLICK_LINK_TTL_MS, newClickId, readServeToken, withClickId } from "./advertiserClicks.ts";
import {
  DELIVERY_COLUMNS,
  OP_SCOPE,
  TEST_KEY_OPS,
  createCampaignOp,
  createCard,
  createTestClick,
  deliveryReport,
  getAccount,
  getBilling,
  getCampaign,
  listCampaignsOp,
  listCards,
  listConversionsOp,
  listPlacements,
  reportConversion,
  setStatus,
  updateCampaign,
  type OpContext,
  type OpName,
  type OpResult,
} from "./advertiserApiOps.ts";
import { handleMcp, MCP_MAX_BODY } from "./advertiserApiMcp.ts";
import type { Clock, IdGen, Store } from "./store.ts";

export const API_PREFIX = "/v1/advertiser-api";
const REST_MAX_BODY = 1_000_000;

export interface AdvertiserApiOptions {
  store: Store;
  verifier: TokenVerifier;
  clock: Clock;
  ids: IdGen;
  /** The key click links are signed with (advertiserClicks.ts), or null when none is configured. */
  clickKey: () => Buffer | null;
}

const NO_STORE = { "cache-control": "no-store", "x-content-type-options": "nosniff" } as const;

const json = (status: number, value: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(value), { status, headers: { ...NO_STORE, "content-type": "application/json; charset=utf-8", ...headers } });
const failure = (status: number, error: string, message: string, headers: Record<string, string> = {}): Response => json(status, { error, message }, headers);

/** A request body, refusing anything over `max` bytes before it is all read. */
export async function readCapped(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) return null;
  if (request.body === null) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const joined = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) { joined.set(chunk, at); at += chunk.byteLength; }
  return new TextDecoder().decode(joined);
}

const isApiPath = (path: string): boolean => path === API_PREFIX || path.startsWith(`${API_PREFIX}/`);
const isKeyPath = (path: string): boolean => path === "/v1/portal/api-keys" || path.startsWith("/v1/portal/api-keys/");
const CLICK_PATH = /^\/v1\/click\/([^/]+)$/;
const isHttps = (value: string): boolean => { try { return new URL(value).protocol === "https:"; } catch { return false; } };

/** The origin a caller reached us on, for artwork URLs (as `requestOrigin` in server.ts). */
function originOf(request: Request): string {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  return `${proto === "http" && !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(url.host) ? "https" : proto}://${url.host}`;
}

export function createAdvertiserApiHandler(options: AdvertiserApiOptions): (request: Request) => Promise<Response | null> {
  const { store, clock } = options;

  /* ── The owner's keys, from the website ───────────────────────────────── */
  async function keys(request: Request, path: string): Promise<Response> {
    const headers: Record<string, string> = { ...corsHeaders(request.headers.get("origin") ?? undefined) };
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...headers, ...NO_STORE } });
    const api = store.advertiserApi;
    if (api === undefined) return failure(503, "not_ready", "API keys need migration 20261206190000_advertiser_api.sql.", headers);
    const bearer = /^Bearer (\S+)$/.exec(request.headers.get("authorization")?.trim() ?? "")?.[1] ?? "";
    // A key never manages keys: refused before the sign-in check, whatever the verifier would say.
    if (looksLikeApiKey(bearer)) return failure(401, "unauthorized", "API keys cannot list, make or revoke keys. Sign in on the website.", headers);
    const auth = await authenticate({ store, verifier: options.verifier, clock }, request.headers.get("authorization") ?? undefined);
    if (!auth.ok) return failure(401, auth.failure, "Sign in to manage API keys.", headers);
    const advertiser = await store.advertiserForOwner(auth.uid);
    if (advertiser === null) return failure(404, "no-advertiser", "Create your advertiser account first: launch a campaign.", headers);
    if (advertiser.status !== "active") return failure(403, "suspended", "This advertiser account is suspended.", headers);
    const limits = { maxActiveKeys: MAX_ACTIVE_KEYS, requestsPerMinute: REQUESTS_PER_MINUTE };

    if (path === "/v1/portal/api-keys" && request.method === "GET") {
      return json(200, { keys: (await api.listKeys(advertiser.advertiserId)).map(keyView), limits }, headers);
    }
    if (path === "/v1/portal/api-keys" && request.method === "POST") {
      const text = await readCapped(request, 4_000);
      let raw: unknown;
      try { raw = text === null ? undefined : JSON.parse(text); } catch { raw = undefined; }
      const wanted = parseNewKey(raw);
      if (wanted === null) return failure(400, "invalid_request", "A key needs a name (1-60 characters), one to three scopes from read, manage and ingest, and mode live or test.", headers);
      const active = (await api.listKeys(advertiser.advertiserId)).filter((key) => key.revokedAt === null);
      if (active.length >= MAX_ACTIVE_KEYS) return failure(409, "too_many_keys", `At most ${MAX_ACTIVE_KEYS} keys at once. Revoke one you no longer use.`, headers);
      const minted = mintKey({ advertiserId: advertiser.advertiserId, ownerUid: auth.uid, ...wanted, now: clock.now() });
      await api.createKey(minted.record);
      // The one and only time the secret leaves the server.
      return json(201, { key: keyView(minted.record), secret: minted.secret, limits }, headers);
    }
    const revoke = /^\/v1\/portal\/api-keys\/(ak_[0-9a-f]{24})\/revoke$/.exec(path);
    if (revoke !== null && request.method === "POST") {
      const done = await api.revokeKey(advertiser.advertiserId, revoke[1]!, clock.now());
      if (!done) return failure(404, "not_found", "No such active key on this account.", headers);
      const key = (await api.listKeys(advertiser.advertiserId)).find((one) => one.keyId === revoke[1]);
      return json(200, { key: key === undefined ? null : keyView(key) }, headers);
    }
    return failure(404, "not_found", "No such route.", headers);
  }

  /* ── The click redirect ───────────────────────────────────────────────── */
  async function click(request: Request, token: string): Promise<Response> {
    const gone = (): Response => new Response("This sponsored link is no longer available.", { status: 404, headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex" } });
    if (request.method !== "GET" && request.method !== "HEAD") return gone();
    const key = options.clickKey();
    const read = readServeToken(token, key);
    if (read === null) return gone();
    const card = await store.getCreative(read.claim.creativeId);
    // The destination is the approved card's own link, from the store. Never from the request.
    if (card === null || card.campaignId !== read.claim.campaignId || card.status !== "approved") return gone();
    if (!isHttps(card.clickUrl)) return gone();
    let location = card.clickUrl;
    const now = clock.now();
    const api = store.advertiserApi;
    if (read.signed && api !== undefined && now - read.claim.servedAt <= CLICK_LINK_TTL_MS && read.claim.servedAt <= now + 300_000) {
      try {
        const campaign = await store.getCampaign(read.claim.campaignId);
        if (campaign !== null) {
          const clickId = await api.recordClick({ clickId: newClickId(false), serveId: read.claim.serveId, advertiserId: campaign.advertiserId, campaignId: campaign.campaignId, creativeId: card.creativeId, at: now });
          location = withClickId(card.clickUrl, clickId) ?? card.clickUrl;
        }
      } catch {
        // A tracking fault never costs the advertiser the visit: on to their link, without an id.
      }
    }
    return new Response(null, { status: 302, headers: { ...NO_STORE, location, "referrer-policy": "no-referrer", "x-robots-tag": "noindex" } });
  }

  /* ── The API ──────────────────────────────────────────────────────────── */

  /** Which operation a route is, and how to run it, or a Response when the route is wrong. */
  function route(request: Request, rest: string, url: URL): { op: OpName; run: (ctx: OpContext, body: unknown) => Promise<OpResult>; body?: true; csv?: (result: unknown) => { name: string; rows: unknown[][] } } | Response {
    const method = request.method;
    const all = (name: string): string[] => url.searchParams.getAll(name).flatMap((value) => value.split(",")).map((value) => value.trim()).filter(Boolean);
    const one = (name: string): string | null => url.searchParams.get(name);
    const wrongMethod = (allowed: string): Response => failure(405, "method_not_allowed", `Use ${allowed}.`, { allow: allowed });
    const campaignPath = /^\/campaigns\/([A-Za-z0-9_.:-]{1,128})(\/(pause|resume|cards))?$/.exec(rest);

    if (rest === "/account") return method === "GET" ? { op: "getAccount", run: (ctx) => getAccount(ctx) } : wrongMethod("GET");
    if (rest === "/billing") return method === "GET" ? { op: "getBilling", run: (ctx) => getBilling(ctx) } : wrongMethod("GET");
    if (rest === "/placements") return method === "GET" ? { op: "listPlacements", run: (ctx) => listPlacements(ctx) } : wrongMethod("GET");
    if (rest === "/campaigns") {
      if (method === "GET") return { op: "listCampaigns", run: (ctx) => listCampaignsOp(ctx) };
      if (method === "POST") return { op: "createCampaign", body: true, run: (ctx, body) => createCampaignOp(ctx, body) };
      return wrongMethod("GET, POST");
    }
    if (campaignPath !== null) {
      const id = campaignPath[1]!;
      const action = campaignPath[3];
      if (action === undefined) {
        if (method === "GET") return { op: "getCampaign", run: (ctx) => getCampaign(ctx, id) };
        if (method === "PATCH") return { op: "updateCampaign", body: true, run: (ctx, body) => updateCampaign(ctx, id, body) };
        return wrongMethod("GET, PATCH");
      }
      if (action === "pause") return method === "POST" ? { op: "pauseCampaign", run: (ctx) => setStatus(ctx, id, "paused") } : wrongMethod("POST");
      if (action === "resume") return method === "POST" ? { op: "resumeCampaign", run: (ctx) => setStatus(ctx, id, "active") } : wrongMethod("POST");
      if (method === "GET") return { op: "listCards", run: (ctx) => listCards(ctx, id) };
      if (method === "POST") return { op: "createCard", body: true, run: (ctx, body) => createCard(ctx, id, body) };
      return wrongMethod("GET, POST");
    }
    if (rest === "/reporting/delivery") {
      if (method !== "GET") return wrongMethod("GET");
      return {
        op: "deliveryReport",
        run: (ctx) => deliveryReport(ctx, { from: one("from"), to: one("to"), groupBy: one("groupBy"), campaignIds: all("campaignId") }),
        csv: (result) => {
          const report = result as { groupBy: string; range: { from: string; to: string }; rows: Record<string, unknown>[] };
          const columns = DELIVERY_COLUMNS.filter((column) => !("groupBy" in column) || column.groupBy === report.groupBy);
          return { name: `adcode-delivery-${report.groupBy}-${report.range.from}-${report.range.to}.csv`, rows: [columns.map((column) => column.id), ...report.rows.map((row) => columns.map((column) => row[column.id] ?? ""))] };
        },
      };
    }
    if (rest === "/reporting/conversions") {
      if (method !== "GET") return wrongMethod("GET");
      const limit = one("limit");
      const csv = one("format") === "csv";
      return {
        op: "listConversions",
        run: (ctx) => listConversionsOp(ctx, {
          from: one("from"), to: one("to"), campaignIds: all("campaignId"), eventTypes: all("eventType"),
          includeTest: one("includeTest") === "true", limit: limit === null ? null : Number(limit), cursor: one("cursor"), all: csv,
        }),
        csv: (result) => {
          const report = result as { range: { from: string; to: string }; conversions: Record<string, unknown>[] };
          const columns = ["eventId", "eventType", "occurredAt", "receivedAt", "clickId", "campaignId", "campaignName", "cardId", "valueMicros", "currency", "test"];
          return { name: `adcode-conversions-${report.range.from}-${report.range.to}.csv`, rows: [columns, ...report.conversions.map((row) => columns.map((column) => row[column] ?? ""))] };
        },
      };
    }
    if (rest === "/conversions") return method === "POST" ? { op: "reportConversion", body: true, run: (ctx, body) => reportConversion(ctx, body) } : wrongMethod("POST");
    if (rest === "/test-clicks") return method === "POST" ? { op: "createTestClick", run: (ctx) => createTestClick(ctx) } : wrongMethod("POST");
    return failure(404, "not_found", "No such route. See https://adcode.bluethenics.com/advertisers/api");
  }

  async function serveApi(request: Request, path: string): Promise<Response> {
    const api = store.advertiserApi;
    if (api === undefined) return failure(503, "not_ready", "The advertiser API needs migration 20261206190000_advertiser_api.sql.");
    const url = new URL(request.url);
    const rest = path.slice(API_PREFIX.length);
    const mcp = rest === "/mcp";
    // MCP answers its own wrong methods (405) after the key check, as the spec expects; nothing else is a route yet.
    const routed = mcp ? null : route(request, rest, url);
    if (routed instanceof Response) return routed;

    const now = clock.now();
    const auth = await authenticateKey(store, api, request.headers.get("authorization"), now);
    if (!auth.ok) return failure(auth.failure.status, auth.failure.error, auth.failure.message, auth.failure.status === 401 ? { "www-authenticate": "Bearer" } : {});
    const principal = auth.principal;
    const wait = await rateLimited(store, principal.key.keyId, now);
    if (wait !== null) return failure(429, "rate_limited", `At most ${REQUESTS_PER_MINUTE} requests a minute per key. Retry after ${wait} seconds.`, { "retry-after": String(wait) });

    const ctx: OpContext = { store, api, clock, ids: options.ids, origin: originOf(request), principal };
    if (mcp) {
      if (principal.key.mode === "test") return failure(403, "test_mode_key", "MCP reads and changes live campaigns, so it takes a live key.");
      if (request.method !== "POST") return new Response("Method not allowed. This MCP server is stateless: POST one JSON-RPC message.", { status: 405, headers: { ...NO_STORE, allow: "POST", "content-type": "text/plain; charset=utf-8" } });
      const text = await readCapped(request, MCP_MAX_BODY);
      if (text === null) return new Response("Request too large: one JSON-RPC message of at most 64 KiB.", { status: 413, headers: { ...NO_STORE, "content-type": "text/plain; charset=utf-8" } });
      return handleMcp(ctx, text, request.headers.get("mcp-protocol-version"));
    }

    const op = routed as Exclude<typeof routed, Response | null>;
    if (principal.key.mode === "test" && !TEST_KEY_OPS.has(op.op)) return failure(403, "test_mode_key", "Test keys only report conversions on test clicks. Use a live key for campaigns and reports.");
    const scope = OP_SCOPE[op.op];
    if (!principal.key.scopes.includes(scope)) return failure(403, "insufficient_scope", `This route needs a key with the ${scope} scope.`);

    let body: unknown;
    if (op.body === true) {
      const text = await readCapped(request, REST_MAX_BODY);
      if (text === null) return failure(413, "too_large", "The body is over 1 MB.");
      try { body = JSON.parse(text) as unknown; } catch { return failure(400, "invalid_json", "The body is not JSON."); }
    }
    const result = await op.run(ctx, body);
    if (!result.ok) return failure(result.status, result.error, result.message);
    if (op.csv !== undefined && url.searchParams.get("format") === "csv") {
      const file = op.csv(result.value);
      return new Response(toCsv(file.rows as unknown[][]), { status: 200, headers: { ...NO_STORE, "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${file.name}"` } });
    }
    return json(result.status, result.value);
  }

  return async (request) => {
    const path = new URL(request.url).pathname;
    if (isApiPath(path)) return serveApi(request, path);
    if (isKeyPath(path)) return keys(request, path);
    const clicked = CLICK_PATH.exec(path);
    if (clicked !== null) return click(request, decodeURIComponent(clicked[1]!));
    return null;
  };
}

