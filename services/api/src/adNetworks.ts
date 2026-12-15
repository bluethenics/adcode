import type { ServeRequestBody, ServeResponseBody, SubmittedReceipt } from "./contract.ts";
import { AD_NETWORK_ID, adNetworkReadiness, isChatNetwork, MAX_SHARE, networkMix, parseAdNetworkConfig, parseNetworkMix } from "./adNetworkConfig.ts";
import { adNetworkEncryptionKeys, decryptAdNetworkKey, encryptAdNetworkKey } from "./adNetworkCrypto.ts";
import { AdNetworkProviderError, previewBeehiiv, requestNetworkCreative, verifyNetworkEvent } from "./adNetworkHttp.ts";
import { checkReceipt, CLOCK_SKEW_MS } from "./plausibility.ts";
import { previewImprezia } from "./impreziaPreview.ts";
import { impreziaKeyMode, isImpreziaSandboxKey, unpackImpression, type ImpreziaKeyMode } from "./impreziaChatAds.ts";
import { impreziaSdkPreviewEndpoint } from "./impreziaSdkPreview.ts";
import { isZeekendKey, zeekendKeyMode, type ZeekendKeyMode } from "./sponsoredNetworks.ts";
import type { AdNetworkConfig } from "./adNetworkConfig.ts";
import type { Clock, IdGen, Store } from "./store.ts";
import { adtentionStatus } from "./adtentionAds.ts";
import { gravityStatus } from "./gravityAds.ts";
import { earningsHeld } from "./earningReview.ts";
import { paidReceiptAllowed } from "./ownPace.ts";
const isImpreziaChat = (config: AdNetworkConfig): boolean => config.provider === "imprezia" && config.imprezia?.kind === "chat";
export interface AdNetworkRuntime { fetchImpl?: typeof fetch; encryptionKeys?: () => readonly string[]; assetOrigin?: string; random?: () => number }
export interface AdNetworkDeps extends AdNetworkRuntime {
  store: Store; clock: Clock; ids: IdGen;
  /** Whether the ADtention publisher id is set as a Worker secret (adtentionAds.ts), for the admin panel. */
  adtentionConfigured?: () => boolean;
  /** Whether the Gravity key is set as a Worker secret (gravityAds.ts), for the admin panel. */
  gravityConfigured?: () => boolean;
}
const keysFor = (deps: AdNetworkRuntime): readonly string[] => (deps.encryptionKeys ?? adNetworkEncryptionKeys)();
/** The saved Imprezia or Zeekend key's environment, read on the server; undefined when there is none or it cannot be read. */
function keyModeOf(deps: AdNetworkRuntime, config: AdNetworkConfig, encrypted: Parameters<typeof decryptAdNetworkKey>[1] | null): ImpreziaKeyMode | ZeekendKeyMode | undefined {
  if ((!isImpreziaChat(config) && config.provider !== "zeekend") || encrypted === null) return undefined;
  try {
    const key = decryptAdNetworkKey(config.id, encrypted, keysFor(deps));
    return config.provider === "zeekend" ? zeekendKeyMode(key) : impreziaKeyMode(key);
  } catch { return undefined; }
}
/**
 * Whether a chat network's connection serves only test cards - a Zeekend `pub_test` key, an
 * Imprezia `api_pub_sandbox_` or beta key - or has no key that can be read. Its cards then pay
 * nobody (networkImpressions.ts): a test ad earns ADCode nothing, so it must not earn a person
 * anything either, and an admin trying a sandbox key in the real app pays out no money.
 */
export async function servesTestCards(deps: AdNetworkRuntime & { store: Pick<Store, "adNetworks"> }, config: AdNetworkConfig): Promise<boolean> {
  const encrypted = await deps.store.adNetworks?.key(config.id) ?? null;
  const mode = keyModeOf(deps, config, encrypted);
  return mode === undefined || mode !== "live";
}

/** The one Imprezia Chat Ads connection "Go live" creates when none exists yet. */
const IMPREZIA_DEFAULT: AdNetworkConfig = { id: "imprezia", name: "Imprezia", provider: "imprezia", enabled: false, priority: 10, viewPayoutMicros: "0", clickPayoutMicros: "0", imprezia: { kind: "chat", id: "" } };
/** The Zeekend Chat Ads connection "Go live" creates when none exists yet: asked before Imprezia. */
const ZEEKEND_DEFAULT: AdNetworkConfig = { id: "zeekend", name: "Zeekend", provider: "zeekend", enabled: false, priority: 5, viewPayoutMicros: "0", clickPayoutMicros: "0", zeekend: { placementId: "chat-main" } };
const validKey = (key: unknown): key is string => typeof key === "string" && key.trim().length > 0 && key.length <= 8192 && !/[\r\n]/.test(key);

/** External demand fills an otherwise empty slot; direct campaigns and test serves always keep priority. */
export async function serveAdNetwork(deps: AdNetworkDeps & { firstPartyOnly?: boolean }, uid: string, body: ServeRequestBody, ttlMs: number): Promise<ServeResponseBody> {
  const port = deps.store.adNetworks;
  if (!port) return { creatives: [] };
  try {
    const all = await port.list();
    if (!deps.firstPartyOnly) {
      const external = await serveExternal(deps, port, all, uid, body, ttlMs);
      if (external.creatives.length > 0) return external;
    }
    return await serveHouse(deps, port, all, uid, ttlMs);
  } catch { /* Additive migration may not yet be applied; ordinary ads continue. */ }
  return { creatives: [] };
}

/**
 * The last resort: one of ADCode's own house ads, when no advertiser and no network filled the
 * slot. Recorded as a delivery like any network card, so a view settles once and pays the
 * person the house ad's small rate from ADCode's side; the serve itself was already paced.
 */
async function serveHouse(deps: AdNetworkDeps, port: NonNullable<Store["adNetworks"]>, all: readonly AdNetworkConfig[], uid: string, ttlMs: number): Promise<ServeResponseBody> {
  const houses = all.filter(config => config.enabled && config.provider === "house" && config.house !== undefined).sort((a, b) => a.id.localeCompare(b.id));
  if (houses.length === 0) return { creatives: [] };
  const config = houses[Math.min(houses.length - 1, Math.floor((deps.random ?? Math.random)() * houses.length))]!;
  const house = config.house!;
  const id = `an_${deps.ids.next("n")}`;
  const now = deps.clock.now();
  await port.recordDelivery({ id, networkId: config.id, uid, creativeId: id, providerCreativeId: `house:${config.id}`, servedAt: now, expiresAt: now + ttlMs,
    viewPayoutMicros: config.viewPayoutMicros, clickPayoutMicros: "0", logoLight: house.logoLight, logoDark: house.logoDark });
  const origin = deps.assetOrigin ?? "https://adcode.bluethenics.com";
  return { creatives: [{ creativeId: id, advertiser: house.advertiser, headline: house.headline, body: house.body === "" ? null : house.body, clickUrl: house.clickUrl,
    logoLight: `${origin}/assets/network_${id}_light.png`, logoDark: `${origin}/assets/network_${id}_dark.png`, ttlMs }] };
}

async function serveExternal(deps: AdNetworkDeps, port: NonNullable<Store["adNetworks"]>, all: readonly AdNetworkConfig[], uid: string, body: ServeRequestBody, ttlMs: number): Promise<ServeResponseBody> {
  {
    const keys = keysFor(deps);
    if (keys.length === 0) return { creatives: [] };
    // Imprezia serves and measures through its browser SDK, never through the native ad API.
    const configs = all.filter(config => config.enabled && config.provider === "http-json")
      .sort((a, b) => a.priority - b.priority).slice(0, 3);
    // Independent requests share one timeout wave, keeping provider failover within the editor's serve deadline.
    const attempts = await Promise.allSettled(configs.map(async config => {
      const encrypted = await port.key(config.id);
      if (!encrypted) return null;
      const key = decryptAdNetworkKey(config.id, encrypted, keys);
      const id = `an_${deps.ids.next("n")}`;
      const creative = await requestNetworkCreative(config, key, body, id, ttlMs, deps.fetchImpl);
      return creative ? { config, id, creative } : null;
    }));
    for (const attempt of attempts) {
      if (attempt.status !== "fulfilled" || !attempt.value) continue;
      const { config, id, creative } = attempt.value;
      const now = deps.clock.now();
      await port.recordDelivery({ id, networkId: config.id, uid, creativeId: id, providerCreativeId: creative.providerCreativeId, servedAt: now, expiresAt: now + creative.ttlMs,
        viewPayoutMicros: config.viewPayoutMicros, clickPayoutMicros: config.clickPayoutMicros, logoLight: creative.logoLight, logoDark: creative.logoDark });
      const { providerCreativeId: _providerId, ...safe } = creative;
      const origin = deps.assetOrigin ?? "https://adcode.bluethenics.com";
      return { creatives: [{ ...safe, creativeId: id, logoLight: `${origin}/assets/network_${id}_light.png`, logoDark: `${origin}/assets/network_${id}_dark.png` }] };
    }
  }
  return { creatives: [] };
}

/** A client receipt proposes an event. Only an owned, plausible delivery confirmed by the provider can earn. */
export async function settleAdNetworkReceipt(deps: AdNetworkDeps, uid: string, receipt: SubmittedReceipt): Promise<"settled" | "duplicate" | "rejected" | "unavailable" | null> {
  if (!receipt.creativeId.startsWith("an_") || !deps.store.adNetworks) return null;
  const port = deps.store.adNetworks;
  try {
    const delivery = await port.delivery(uid, receipt.creativeId);
    if (!delivery) return "rejected";
    if (receipt.outcome !== "dismissed" && delivery.settledEvents?.includes(receipt.outcome)) return "duplicate";
    const now = deps.clock.now();
    const verdict = checkReceipt(receipt, { serveId: delivery.id, uid, creativeId: delivery.creativeId, campaignId: delivery.networkId, servedAt: delivery.servedAt, expiresAt: delivery.expiresAt, maxBidCpmMicros: 0n, clearingCpmMicros: 0n, costMicros: 0n }, now);
    if (!verdict.ok || receipt.outcome === "dismissed" || receipt.shownAt + receipt.dwellMs > now + CLOCK_SKEW_MS) return "rejected";
    const [config, encrypted] = await Promise.all([port.get(delivery.networkId), port.key(delivery.networkId)]);
    if (!config?.enabled) return "rejected";
    // Every card this path pays is paid by ADCode (2026-12-06): none to an account held in the
    // earnings review, and none past the account's daily views or clicks, as for own cards.
    if (await earningsHeld(deps.store.earningReviews, uid)) return "rejected";
    if (config.provider === "house") {
      // A house ad pays for views only; its click is the person's own business.
      if (receipt.outcome !== "impression") return "rejected";
      if (await paidReceiptAllowed(deps.store, await deps.store.getConfig(), uid, "impression", now) !== null) return "rejected";
      return await port.settle(delivery.id, "impression", `house:${delivery.id}:impression`, now) ? "settled" : "duplicate";
    }
    if (!encrypted) return "rejected";
    const key = decryptAdNetworkKey(config.id, encrypted, keysFor(deps));
    if (isImpreziaChat(config)) {
      // Honor receipts for previously issued deliveries, without issuing any new provider
      // requests. New Imprezia cards and their impression reports belong entirely to the SDK.
      const impression = unpackImpression(delivery.providerCreativeId);
      if (!impression) return "rejected";
      if (!await port.settle(delivery.id, receipt.outcome, `${impression.uuid}:${receipt.outcome}`, now)) return "duplicate";
      return "settled";
    }
    const providerEventId = await verifyNetworkEvent(config, key, delivery, receipt.outcome, deps.fetchImpl);
    if (!providerEventId) return "rejected";
    return await port.settle(delivery.id, receipt.outcome, providerEventId, now) ? "settled" : "duplicate";
  } catch { return "unavailable"; }
}

export async function handleAdNetworkAdmin(deps: AdNetworkDeps, adminUid: string, path: string, method: string, raw?: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const port = deps.store.adNetworks;
  const response = (status: number, body: Record<string, unknown>) => ({ status, body });
  if (!port) return response(503, { error: "ad-networks-unavailable" });
  if (path === "/v1/admin/ad-networks") {
    if (method === "GET") {
      const networks = await Promise.all((await port.list()).map(async config => {
        const encrypted = await port.key(config.id);
        const keyConfigured = encrypted !== null, keyMode = keyModeOf(deps, config, encrypted);
        return { ...config, keyConfigured, readiness: adNetworkReadiness(config, keyConfigured), ...(keyMode === undefined ? {} : { keyMode }) };
      }));
      // Each network's cards in the last day and week, beside the shares the admin set. Null
      // when they cannot be read (no impressions store, or the database is a migration behind).
      const summary = await deps.store.networkImpressions?.summary(deps.clock.now()).catch(() => null) ?? null;
      // And their clicks (networkClicks.ts): null before migration 20261129121000.
      const clicked = await deps.store.networkClicks?.summary(deps.clock.now()).catch(() => null) ?? null;
      return response(200, { networks, credentialsManageable: keysFor(deps).length > 0, shown: summary?.byNetwork ?? null, clicked, adtention: adtentionStatus(deps.adtentionConfigured?.() ?? false), gravity: gravityStatus(deps.gravityConfigured?.() ?? false) });
    }
    if (method === "PUT") {
      const config = parseAdNetworkConfig(raw);
      if (!config) return response(400, { error: "invalid-network", message: "Check the network settings. Named providers support previews only; Imprezia needs provisioned inventory and zero payouts." });
      if (config.enabled && config.provider !== "house" && (!keysFor(deps).length || !await port.key(config.id))) return response(409, { error: "key-required", message: "Save the connection disabled, then save its API key before enabling it." });
      await port.put(config, adminUid, deps.clock.now());
      await deps.store.writeAudit({ adminUid, action: "ad-network-save", subjectUid: config.id, at: deps.clock.now() });
      return response(200, { ok: true });
    }
    return response(405, { error: "method-not-allowed" });
  }
  // The traffic split in one save: each chat network's share of the slots and where its cards
  // may appear (adNetworkConfig.ts NetworkMix). Everything is checked before anything is saved,
  // so a split is never left half applied.
  if (path === "/v1/admin/ad-networks/mix" && method === "PUT") {
    const list = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)["networks"] : undefined;
    if (!Array.isArray(list) || list.length === 0 || list.length > 20) return response(400, { error: "invalid-mix", message: "Send each network's share and places." });
    const updates: AdNetworkConfig[] = [];
    for (const entry of list) {
      const id = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>)["id"] : undefined;
      if (typeof id !== "string" || !AD_NETWORK_ID.test(id) || updates.some((one) => one.id === id)) return response(400, { error: "invalid-mix", message: "Each network may appear once." });
      const config = await port.get(id);
      if (!config || !isChatNetwork(config)) return response(404, { error: "not-found", message: `${id} is not a sponsored-card network.` });
      const mix = parseNetworkMix({ share: (entry as Record<string, unknown>)["share"], places: (entry as Record<string, unknown>)["places"] });
      if (!mix) return response(400, { error: "invalid-mix", message: `Give ${config.name} a whole-number share from 0 to ${MAX_SHARE} and pick its places from the ad box, notifications and under replies.` });
      updates.push({ ...config, mix });
    }
    const now = deps.clock.now();
    for (const config of updates) await port.put(config, adminUid, now);
    await deps.store.writeAudit({ adminUid, action: "ad-network-mix-save", subjectUid: updates.map((config) => config.id).join(","), at: now });
    return response(200, { ok: true, mix: updates.map((config) => ({ id: config.id, ...networkMix(config) })) });
  }
  // Going live with Imprezia in one step: save the production key, then turn delivery on. A
  // sandbox key is refused here, because "live" with test ads would earn nothing and look done.
  if (path === "/v1/admin/ad-networks/imprezia-live" && method === "POST") {
    const body = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const key = typeof body["key"] === "string" ? body["key"].trim() : body["key"];
    if (!validKey(key)) return response(400, { error: "invalid-key", message: "Paste the publisher API key from Imprezia's API Keys page." });
    if (impreziaKeyMode(key) === "sandbox") return response(400, { error: "sandbox-key", message: "That is a sandbox key (api_pub_sandbox_…): it serves test ads that earn nothing. Paste the production key to go live, or save a sandbox key from the connection's API key box to test." });
    const keys = keysFor(deps);
    if (!keys[0]) return response(503, { error: "encryption-not-configured", message: "Set AD_NETWORK_ENCRYPTION_KEY once before saving provider API keys." });
    const chats = (await port.list()).filter(isImpreziaChat).sort((a, b) => a.priority - b.priority);
    const config = chats[0] ?? IMPREZIA_DEFAULT;
    if (chats[0] === undefined) await port.put(config, adminUid, deps.clock.now());
    await port.putKey(config.id, encryptAdNetworkKey(config.id, key, keys[0]));
    await port.put({ ...config, enabled: true }, adminUid, deps.clock.now());
    await deps.store.writeAudit({ adminUid, action: "ad-network-key-save", subjectUid: config.id, at: deps.clock.now() });
    await deps.store.writeAudit({ adminUid, action: "ad-network-save", subjectUid: config.id, at: deps.clock.now() });
    return response(200, { ok: true, id: config.id, keyMode: impreziaKeyMode(key), enabled: true });
  }
  // The same one step for Zeekend: only a pub_live_ key goes live, because test placements earn nothing.
  if (path === "/v1/admin/ad-networks/zeekend-live" && method === "POST") {
    const body = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const key = typeof body["key"] === "string" ? body["key"].trim() : body["key"];
    if (!validKey(key) || !isZeekendKey(key)) return response(400, { error: "invalid-key", message: "That isn't a Zeekend publisher key. Paste the pub_live_… key Zeekend sent you." });
    if (zeekendKeyMode(key) === "sandbox") return response(400, { error: "sandbox-key", message: "That is a test key (pub_test, pub_sandbox or pub_demo): its placements are tests that earn nothing. Paste the pub_live_… key to go live, or save a test key from the connection's API key box." });
    const keys = keysFor(deps);
    if (!keys[0]) return response(503, { error: "encryption-not-configured", message: "Set AD_NETWORK_ENCRYPTION_KEY once before saving provider API keys." });
    const existing = (await port.list()).filter(config => config.provider === "zeekend").sort((a, b) => a.priority - b.priority);
    const config = existing[0] ?? ZEEKEND_DEFAULT;
    if (existing[0] === undefined) await port.put(config, adminUid, deps.clock.now());
    await port.putKey(config.id, encryptAdNetworkKey(config.id, key, keys[0]));
    await port.put({ ...config, enabled: true }, adminUid, deps.clock.now());
    await deps.store.writeAudit({ adminUid, action: "ad-network-key-save", subjectUid: config.id, at: deps.clock.now() });
    await deps.store.writeAudit({ adminUid, action: "ad-network-save", subjectUid: config.id, at: deps.clock.now() });
    return response(200, { ok: true, id: config.id, keyMode: "live", enabled: true });
  }
  const match = /^\/v1\/admin\/ad-networks\/([a-z0-9-]+)\/(key|test)$/.exec(path);
  if (!match || !AD_NETWORK_ID.test(match[1]!)) return response(404, { error: "not-found" });
  const id = match[1]!;
  const config = await port.get(id);
  if (!config) return response(404, { error: "not-found" });
  if (match[2] === "key" && method === "PUT") {
    const key = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>)["key"] : undefined;
    if (key !== null && !validKey(key)) return response(400, { error: "invalid-key" });
    if (key !== null && config.provider === "zeekend" && !isZeekendKey((key as string).trim())) return response(400, { error: "invalid-key", message: "That isn't a Zeekend publisher key. Paste the pub_live_… key Zeekend sent you, or pub_test to try test placements." });
    const keys = keysFor(deps);
    if (key !== null && !keys[0]) return response(503, { error: "encryption-not-configured", message: "Set AD_NETWORK_ENCRYPTION_KEY once before saving provider API keys." });
    await port.putKey(id, key === null ? null : encryptAdNetworkKey(id, config.provider === "zeekend" ? (key as string).trim() : key as string, keys[0]!));
    await deps.store.writeAudit({ adminUid, action: key === null ? "ad-network-key-remove" : "ad-network-key-save", subjectUid: id, at: deps.clock.now() });
    return response(200, { ok: true, keyConfigured: key !== null, ...(key !== null && isImpreziaChat(config) ? { keyMode: impreziaKeyMode((key as string).trim()) } : {}), ...(key !== null && config.provider === "zeekend" ? { keyMode: zeekendKeyMode((key as string).trim()) } : {}) });
  }
  if (match[2] === "test" && method === "POST") {
    if (config.provider === "imprezia" && !config.imprezia) return response(409, { error: "inventory-required", message: "Enter the app bundle or site domain provisioned by Imprezia Exchange before testing." });
    // A house ad needs no provider: the test shows the card as written.
    if (config.provider === "house" && config.house) return response(200, { ok: true, creative: { creativeId: "house-test", advertiser: config.house.advertiser, headline: config.house.headline, body: config.house.body || null, clickUrl: config.house.clickUrl, logoLight: config.house.logoLight, logoDark: config.house.logoDark, ttlMs: 0 }, readiness: "ready" });
    const encrypted = await port.key(id);
    if (!encrypted) return response(409, { error: "key-required" });
    try {
      const key = decryptAdNetworkKey(id, encrypted, keysFor(deps));
      // The browser runs the real SDK and its renderer. This endpoint only grants access
      // to the selected saved connection, including while it is disabled for users.
      if (isImpreziaChat(config)) return response(200, { ok: true, sandbox: isImpreziaSandboxKey(key), sdk: {
        endpoint: impreziaSdkPreviewEndpoint(id, key, keysFor(deps)[0]!, deps.clock.now()),
        placementId: config.imprezia!.id,
      } });
      // Zeekend's SDK runs only on the sponsored page, so the test confirms what the server can:
      // a well-formed key, which environment it is, and the placement the page will ask for.
      if (config.provider === "zeekend") return response(200, { ok: true, sandbox: zeekendKeyMode(key) === "sandbox", zeekend: { placementId: config.zeekend?.placementId ?? "chat-main", keyMode: zeekendKeyMode(key), validKey: isZeekendKey(key) } });
      if (config.provider === "imprezia") return response(200, { ok: true, creative: await previewImprezia(config, key, deps.ids.next("test"), deps.fetchImpl), readiness: "exchange-test-only" });
      if (config.provider === "beehiiv") return response(200, { ok: true, advertisements: await previewBeehiiv(config, key, deps.fetchImpl), readiness: "newsletter-preview-only" });
      const creative = await requestNetworkCreative(config, key, { tags: [], themeKind: "light", count: 1 }, deps.ids.next("test"), 60_000, deps.fetchImpl);
      return response(200, { ok: true, creative });
    } catch (error) {
      return response(502, { error: "provider-unavailable", message: error instanceof AdNetworkProviderError ? error.message : "The connection could not be tested. Check the API key and encryption settings." });
    }
  }
  return response(405, { error: "method-not-allowed" });
}
