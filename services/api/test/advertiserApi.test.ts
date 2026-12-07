/**
 * The advertiser API (advertiserApi.ts, 2026-12-06): keys, scopes, ownership, test keys, rate
 * limits, click tracking, conversions, reports and MCP - over HTTP, as a caller sees them.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { sha256Hex } from "../src/advertiserApiKeys.ts";
import { clickSigningKey, readServeToken, signServe } from "../src/advertiserClicks.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 11, 6, 12);
const DAY = 86_400_000;
const CLICK_SECRET = "a-test-click-secret-0123456789";

const verifier: TokenVerifier = {
  async verify(token) {
    // Like the real verifier, nothing shaped like an API key is a sign-in token... except that the
    // fake would accept anything, which is exactly why the routes must refuse keys themselves.
    return { uid: token, claims: { email: `${token}@example.com`, email_verified: true } };
  },
};

type Json = Record<string, any>;

function setup() {
  let now = NOW;
  let n = 0;
  const store = createMemoryStore();
  const handle = createFetchHandler({ store, clock: { now: () => now }, verifier, siteOrigin: "https://adcode.test", ids: { next: (prefix) => `${prefix}-${++n}` }, advertiserClickKey: () => CLICK_SECRET });
  const web = (uid: string, path: string, init: RequestInit = {}) =>
    handle(new Request(`https://adcode.test${path}`, { ...init, headers: { authorization: `Bearer ${uid}`, "content-type": "application/json", ...(init.headers as Record<string, string> | undefined) } }));
  const call = (secret: string, path: string, init: RequestInit = {}) =>
    handle(new Request(`https://adcode.test/v1/advertiser-api${path}`, { ...init, headers: { authorization: `Bearer ${secret}`, "content-type": "application/json", ...(init.headers as Record<string, string> | undefined) } }));
  const post = (secret: string, path: string, body: unknown) => call(secret, path, { method: "POST", body: JSON.stringify(body) });

  async function advertiser(uid: string, fundedMicros = 0n): Promise<string> {
    const made = await (await web(uid, "/v1/portal/advertiser", { method: "POST", body: JSON.stringify({ name: `${uid} Inc` }) })).json() as Json;
    const record = (await store.getAdvertiser(made["advertiserId"]))!;
    await store.putAdvertiser({ ...record, fundedMicros });
    return made["advertiserId"];
  }
  async function mint(uid: string, scopes: string[], mode: "live" | "test" = "live"): Promise<{ secret: string; keyId: string }> {
    const response = await web(uid, "/v1/portal/api-keys", { method: "POST", body: JSON.stringify({ name: "Server", scopes, mode }) });
    expect(response.status).toBe(201);
    const body = await response.json() as Json;
    return { secret: body["secret"], keyId: body["key"]["keyId"] };
  }
  /** A funded, live campaign with one approved card, made through the API as a new advertiser would. */
  async function liveCampaign(manage: string, url = "https://shop.example/landing?utm_source=adcode"): Promise<{ campaignId: string; cardId: string }> {
    const made = await (await post(manage, "/campaigns", { name: "Launch", cpmMicros: "5000000", budgetMicros: "10000000", targetTags: [] })).json() as Json;
    const campaignId = made["campaign"]["campaignId"];
    const card = await post(manage, `/campaigns/${campaignId}/cards`, { advertiser: "Shop", headline: "Ship faster", body: null, clickUrl: url, logoLight: "https://cdn.example/l.png", logoDark: "https://cdn.example/d.png" });
    expect(card.status).toBe(201);
    const cardBody = await card.json() as Json;
    // A new advertiser's first card waits for a person (Ad safety): an administrator approves it here.
    expect(cardBody["card"]["status"]).toBe("pending");
    const record = (await store.getCreative(cardBody["card"]["creativeId"]))!;
    await store.putCreative({ ...record, status: "approved" });
    const resumed = await post(manage, `/campaigns/${campaignId}/resume`, {});
    expect(resumed.status).toBe(200);
    return { campaignId, cardId: record.creativeId };
  }
  const serve = async (viewer: string): Promise<Json[]> =>
    ((await (await web(viewer, "/v1/serve", { method: "POST", body: JSON.stringify({ tags: [], themeKind: "dark", count: 1 }) })).json()) as Json)["creatives"];

  return { store, handle, web, call, post, advertiser, mint, liveCampaign, serve, advance: (ms: number) => { now += ms; }, now: () => now };
}

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => { logs.push(args.map(String).join(" ")); });
  }
});
afterEach(() => { vi.restoreAllMocks(); });

describe("keys on the website", () => {
  it("are shown once, stored only as a hash, and listed by prefix, created and last used", async () => {
    const t = setup();
    const advertiserId = await t.advertiser("owner-a");
    const { secret, keyId } = await t.mint("owner-a", ["read"]);
    expect(secret).toMatch(/^adcadv_[A-Za-z0-9_-]{43}$/);
    const stored = (await t.store.advertiserApi!.listKeys(advertiserId))[0]!;
    expect(stored.tokenHash).toBe(sha256Hex(secret));
    expect(JSON.stringify(stored)).not.toContain(secret.slice(7));

    expect((await t.call(secret, "/account")).status).toBe(200);
    const list = await (await t.web("owner-a", "/v1/portal/api-keys")).json() as Json;
    expect(list["keys"]).toHaveLength(1);
    expect(list["keys"][0]).toMatchObject({ keyId, name: "Server", scopes: ["read"], mode: "live", createdAt: NOW, lastUsedAt: NOW, revokedAt: null });
    expect(list["keys"][0]["prefix"]).toBe(secret.slice(0, 11));
    expect(JSON.stringify(list)).not.toContain(secret);
    expect(JSON.stringify(list)).not.toContain(stored.tokenHash);
  });

  it("refuses an API key on the key routes, so no key can mint or revoke keys", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const { secret, keyId } = await t.mint("owner-a", ["read", "manage", "ingest"]);
    expect((await t.web(secret, "/v1/portal/api-keys")).status).toBe(401);
    expect((await t.web(secret, "/v1/portal/api-keys", { method: "POST", body: JSON.stringify({ name: "x", scopes: ["read"] }) })).status).toBe(401);
    expect((await t.web(secret, `/v1/portal/api-keys/${keyId}/revoke`, { method: "POST" })).status).toBe(401);
  });

  it("refuses unknown scopes, empty scopes and a 21st active key", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    for (const scopes of [[], ["admin"], ["read", "read"], "read"]) {
      expect((await t.web("owner-a", "/v1/portal/api-keys", { method: "POST", body: JSON.stringify({ name: "x", scopes }) })).status).toBe(400);
    }
    for (let i = 0; i < 20; i += 1) await t.mint("owner-a", ["read"]);
    expect((await t.web("owner-a", "/v1/portal/api-keys", { method: "POST", body: JSON.stringify({ name: "x", scopes: ["read"] }) })).status).toBe(409);
  });

  it("revokes only the owner's own keys", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    await t.advertiser("owner-b");
    const a = await t.mint("owner-a", ["read"]);
    expect((await t.web("owner-b", `/v1/portal/api-keys/${a.keyId}/revoke`, { method: "POST" })).status).toBe(404);
    expect((await t.call(a.secret, "/account")).status).toBe(200);
  });
});

describe("authentication", () => {
  it("answers a revoked key exactly like an unknown one: 401", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const { secret, keyId } = await t.mint("owner-a", ["read"]);
    expect((await t.web("owner-a", `/v1/portal/api-keys/${keyId}/revoke`, { method: "POST" })).status).toBe(200);
    const revoked = await t.call(secret, "/account");
    const unknown = await t.call(`adcadv_${"A".repeat(43)}`, "/account");
    expect(revoked.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await revoked.json()).toEqual(await unknown.json());
  });

  it("refuses a website sign-in token, a missing header and a malformed key with 401", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    expect((await t.call("owner-a", "/account")).status).toBe(401);
    expect((await t.handle(new Request("https://adcode.test/v1/advertiser-api/account"))).status).toBe(401);
    expect((await t.call("adcadv_short", "/account")).status).toBe(401);
  });

  it("stops a key when its account is suspended or its maker no longer owns it", async () => {
    const t = setup();
    const advertiserId = await t.advertiser("owner-a");
    const { secret } = await t.mint("owner-a", ["read"]);
    const record = (await t.store.getAdvertiser(advertiserId))!;
    await t.store.putAdvertiser({ ...record, status: "suspended" });
    expect((await t.call(secret, "/account")).status).toBe(403);
    await t.store.putAdvertiser({ ...record, ownerUids: ["someone-else"] });
    expect((await t.call(secret, "/account")).status).toBe(403);
    await t.store.putAdvertiser(record);
    expect((await t.call(secret, "/account")).status).toBe(200);
    const user = (await t.store.getUser("owner-a"))!;
    await t.store.putUser({ ...user, status: "banned" });
    expect((await t.call(secret, "/account")).status).toBe(403);
  });

  it("sends no CORS headers: a key belongs on a server", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const { secret } = await t.mint("owner-a", ["read"]);
    const response = await t.call(secret, "/account", { headers: { origin: "https://adcode.bluethenics.com" } });
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});

describe("scopes", () => {
  it("gives 403 insufficient_scope for every route outside the key's one scope", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const read = (await t.mint("owner-a", ["read"])).secret;
    const manage = (await t.mint("owner-a", ["manage"])).secret;
    const ingest = (await t.mint("owner-a", ["ingest"])).secret;
    const campaign = { name: "C", cpmMicros: "5000000", budgetMicros: "10000000", targetTags: [] };

    const readRefused = await t.post(read, "/campaigns", campaign);
    expect(readRefused.status).toBe(403);
    expect((await readRefused.json() as Json)["error"]).toBe("insufficient_scope");
    expect((await t.post(read, "/conversions", {})).status).toBe(403);
    expect((await t.call(manage, "/reporting/delivery")).status).toBe(403);
    expect((await t.call(manage, "/campaigns")).status).toBe(403);
    expect((await t.call(ingest, "/campaigns")).status).toBe(403);
    expect((await t.post(ingest, "/campaigns", campaign)).status).toBe(403);
    expect((await t.call(ingest, "/billing")).status).toBe(403);

    expect((await t.post(manage, "/campaigns", campaign)).status).toBe(201);
    expect((await t.call(read, "/campaigns")).status).toBe(200);
  });

  it("has no route that tops up, pays or touches keys", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const all = (await t.mint("owner-a", ["read", "manage", "ingest"])).secret;
    for (const path of ["/checkout", "/billing/top-up", "/api-keys", "/keys", "/payment-methods"]) {
      expect((await t.post(all, path, { amountMicros: "1000000" })).status).toBe(404);
    }
    expect((await t.post(all, "/billing", {})).status).toBe(405);
  });
});

describe("ownership", () => {
  it("reports another advertiser's campaign as not found, never forbidden, on every route", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    await t.advertiser("owner-b", 50_000_000n);
    const a = (await t.mint("owner-a", ["read", "manage"])).secret;
    const b = (await t.mint("owner-b", ["read", "manage"])).secret;
    const { campaignId } = await t.liveCampaign(a);

    expect((await t.call(b, `/campaigns/${campaignId}`)).status).toBe(404);
    expect((await t.call(b, `/campaigns/${campaignId}/cards`)).status).toBe(404);
    expect((await t.post(b, `/campaigns/${campaignId}/pause`, {})).status).toBe(404);
    expect((await t.post(b, `/campaigns/${campaignId}/resume`, {})).status).toBe(404);
    expect((await t.call(b, `/campaigns/${campaignId}`, { method: "PATCH", body: JSON.stringify({ name: "Mine now" }) })).status).toBe(404);
    expect((await t.post(b, `/campaigns/${campaignId}/cards`, { advertiser: "X", headline: "X", clickUrl: "https://evil.example", logoLight: "https://cdn.example/l.png", logoDark: "https://cdn.example/d.png" })).status).toBe(404);
    expect((await t.call(b, "/campaigns")).status).toBe(200);
    expect(((await (await t.call(b, "/campaigns")).json()) as Json)["campaigns"]).toEqual([]);
    const report = await (await t.call(b, `/reporting/delivery?campaignId=${campaignId}`)).json() as Json;
    expect(report["rows"]).toEqual([]);
    // Untouched.
    expect((await t.store.getCampaign(campaignId))!.name).toBe("Launch");
    expect((await t.store.getCampaign(campaignId))!.status).toBe("active");
  });
});

describe("managing campaigns", () => {
  it("creates paused, changes only while paused, and resumes only within the paid balance", async () => {
    const t = setup();
    const advertiserId = await t.advertiser("owner-a", 12_000_000n);
    const manage = (await t.mint("owner-a", ["manage", "read"])).secret;
    const { campaignId } = await t.liveCampaign(manage);
    expect((await t.store.getAdvertiser(advertiserId))!.reservedMicros).toBe(10_000_000n);

    const refused = await t.call(manage, `/campaigns/${campaignId}`, { method: "PATCH", body: JSON.stringify({ budgetMicros: "20000000" }) });
    expect(refused.status).toBe(409);
    expect((await t.post(manage, `/campaigns/${campaignId}/pause`, {})).status).toBe(200);
    expect((await t.store.getAdvertiser(advertiserId))!.reservedMicros).toBe(0n);

    expect((await t.call(manage, `/campaigns/${campaignId}`, { method: "PATCH", body: JSON.stringify({ budgetMicros: "1" }) })).status).toBe(400);
    expect((await t.call(manage, `/campaigns/${campaignId}`, { method: "PATCH", body: JSON.stringify({ status: "active" }) })).status).toBe(400);
    const patched = await t.call(manage, `/campaigns/${campaignId}`, { method: "PATCH", body: JSON.stringify({ name: "Bigger", budgetMicros: "20000000" }) });
    expect(patched.status).toBe(200);
    expect(((await patched.json()) as Json)["campaign"]).toMatchObject({ name: "Bigger", budgetMicros: "20000000", status: "paused" });

    // 20 USD of budget against 12 USD paid: refused, nothing reserved. No API route can add credits.
    const short = await t.post(manage, `/campaigns/${campaignId}/resume`, {});
    expect(short.status).toBe(402);
    expect(((await short.json()) as Json)["error"]).toBe("insufficient_funds");
    expect((await t.store.getAdvertiser(advertiserId))!.reservedMicros).toBe(0n);
  });

  it("holds a new advertiser's card for review, exactly as the website does", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const manage = (await t.mint("owner-a", ["manage"])).secret;
    const made = await (await t.post(manage, "/campaigns", { name: "C", cpmMicros: "5000000", budgetMicros: "10000000", targetTags: [] })).json() as Json;
    const campaignId = made["campaign"]["campaignId"];
    expect(made["campaign"]["status"]).toBe("paused");
    const card = await (await t.post(manage, `/campaigns/${campaignId}/cards`, { advertiser: "Shop", headline: "Hello", clickUrl: "https://shop.example", logoLight: "https://cdn.example/l.png", logoDark: "https://cdn.example/d.png" })).json() as Json;
    expect(card["card"]["status"]).toBe("pending");
    const resume = await t.post(manage, `/campaigns/${campaignId}/resume`, {});
    expect(resume.status).toBe(409);
    expect(((await resume.json()) as Json)["error"]).toBe("no_approved_card");
    expect((await t.post(manage, `/campaigns/${campaignId}/cards`, { advertiser: "Shop", headline: "Hello", clickUrl: "http://plain.example", logoLight: "https://cdn.example/l.png", logoDark: "https://cdn.example/d.png" })).status).toBe(400);
  });
});

describe("test keys", () => {
  it("never touch live data: every live route and MCP refuse them", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const test = (await t.mint("owner-a", ["read", "manage", "ingest"], "test")).secret;
    expect(test).toMatch(/^adcadv_test_/);
    for (const [method, path] of [["GET", "/account"], ["GET", "/billing"], ["GET", "/campaigns"], ["POST", "/campaigns"], ["GET", "/reporting/delivery"], ["GET", "/reporting/conversions"], ["POST", "/mcp"]] as const) {
      const response = await t.call(test, path, { method, ...(method === "POST" ? { body: "{}" } : {}) });
      expect(response.status, path).toBe(403);
      expect(((await response.json()) as Json)["error"], path).toBe("test_mode_key");
    }
  });

  it("report conversions on test clicks only, kept apart from live figures", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const live = (await t.mint("owner-a", ["read", "manage", "ingest"])).secret;
    const test = (await t.mint("owner-a", ["ingest"], "test")).secret;
    const made = await t.post(test, "/test-clicks", {});
    expect(made.status).toBe(201);
    const { clickId } = await made.json() as Json;
    expect(clickId).toMatch(/^tc1_/);
    expect((await t.post(live, "/test-clicks", {})).status).toBe(403);

    const event = { clickId, eventType: "signup_completed", eventId: "t-1", occurredAt: new Date(NOW).toISOString() };
    expect(await (await t.post(test, "/conversions", event)).json()).toMatchObject({ accepted: true, deduped: false, test: true });
    const liveOnTest = await t.post(live, "/conversions", { ...event, eventId: "t-2" });
    expect(liveOnTest.status).toBe(403);
    expect(((await liveOnTest.json()) as Json)["error"]).toBe("test_click");

    // A live click reported with a test key: refused.
    const { campaignId } = await t.liveCampaign(live);
    const liveClick = await clickThrough(t, "viewer-1");
    const testOnLive = await t.post(test, "/conversions", { ...event, clickId: liveClick, eventId: "t-3" });
    expect(testOnLive.status).toBe(403);
    expect(((await testOnLive.json()) as Json)["error"]).toBe("test_mode_key");

    const report = await (await t.call(live, "/reporting/conversions")).json() as Json;
    expect(report["conversions"]).toEqual([]);
    const withTest = await (await t.call(live, "/reporting/conversions?includeTest=true")).json() as Json;
    expect(withTest["conversions"]).toHaveLength(1);
    expect(withTest["conversions"][0]).toMatchObject({ eventId: "t-1", test: true, campaignId: null });
    const delivery = await (await t.call(live, `/reporting/delivery?campaignId=${campaignId}`)).json() as Json;
    expect(delivery["totals"]["conversions"]).toBe(0);
  });
});

/** Serves the live campaign's card to a viewer, follows its link, and returns the adcclid it landed with. */
async function clickThrough(t: ReturnType<typeof setup>, viewer: string): Promise<string> {
  const [card] = await t.serve(viewer);
  expect(card?.["clickUrl"]).toMatch(/^https:\/\/adcode\.test\/v1\/click\//);
  const hop = await t.handle(new Request(card!["clickUrl"]));
  expect(hop.status).toBe(302);
  const landed = new URL(hop.headers.get("location")!);
  expect(landed.origin + landed.pathname).toBe("https://shop.example/landing");
  expect(landed.searchParams.get("utm_source")).toBe("adcode");
  return landed.searchParams.get("adcclid")!;
}

describe("click tracking", () => {
  it("leaves card links untouched unless the advertiser has a live ingest key", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const manage = (await t.mint("owner-a", ["manage"])).secret;
    await t.liveCampaign(manage);
    expect((await t.serve("viewer-1"))[0]!["clickUrl"]).toBe("https://shop.example/landing?utm_source=adcode");
    await t.mint("owner-a", ["ingest"], "test");
    t.advance(61_000);
    expect((await t.serve("viewer-2"))[0]!["clickUrl"]).toBe("https://shop.example/landing?utm_source=adcode");
    await t.mint("owner-a", ["ingest"]);
    t.advance(61_000);
    expect((await t.serve("viewer-3"))[0]!["clickUrl"]).toMatch(/^https:\/\/adcode\.test\/v1\/click\//);
  });

  it("records one click per serve and sends people to the card's own link with adcclid", async () => {
    const t = setup();
    const advertiserId = await t.advertiser("owner-a", 50_000_000n);
    const key = (await t.mint("owner-a", ["manage", "ingest"])).secret;
    await t.liveCampaign(key);
    const [card] = await t.serve("viewer-1");
    const first = new URL((await t.handle(new Request(card!["clickUrl"]))).headers.get("location")!).searchParams.get("adcclid");
    const again = new URL((await t.handle(new Request(card!["clickUrl"]))).headers.get("location")!).searchParams.get("adcclid");
    expect(first).toMatch(/^c1_[A-Za-z0-9_-]{32}$/);
    expect(again).toBe(first);
    expect(advertiserId).toBeTruthy();
  });

  it("never redirects anywhere the approved card does not point, and refuses tokens it did not sign", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const key = (await t.mint("owner-a", ["manage", "ingest"])).secret;
    const { campaignId, cardId } = await t.liveCampaign(key);
    const [card] = await t.serve("viewer-1");
    const token = card!["clickUrl"].split("/v1/click/")[1]!;
    const claim = readServeToken(token, clickSigningKey(CLICK_SECRET))!;
    expect(claim.signed).toBe(true);

    // Signed with another key: still the card's own link, but no click id is made.
    const forged = signServe({ ...claim.claim, serveId: "s-forged" }, clickSigningKey("somebody-elses-secret-key")!);
    const hop = await t.handle(new Request(`https://adcode.test/v1/click/${forged}`));
    expect(hop.status).toBe(302);
    expect(new URL(hop.headers.get("location")!).searchParams.get("adcclid")).toBeNull();
    expect(hop.headers.get("location")!.startsWith("https://shop.example/landing")).toBe(true);
    // A query string cannot steer it.
    const steered = await t.handle(new Request(`https://adcode.test/v1/click/${token}?to=https://evil.example`));
    expect(new URL(steered.headers.get("location")!).host).toBe("shop.example");
    // A card that is not approved, or a campaign that does not match, is not a link at all.
    expect((await t.handle(new Request(`https://adcode.test/v1/click/${signServe({ ...claim.claim, campaignId: "camp-other" }, clickSigningKey(CLICK_SECRET)!)}`))).status).toBe(404);
    const record = (await t.store.getCreative(cardId))!;
    await t.store.putCreative({ ...record, status: "rejected" });
    expect((await t.handle(new Request(card!["clickUrl"]))).status).toBe(404);
    expect((await t.handle(new Request("https://adcode.test/v1/click/not-a-token"))).status).toBe(404);
    expect(campaignId).toBeTruthy();
  });
});

describe("conversions", () => {
  it("records once, dedupes retries, refuses a reused event id, an old event and another advertiser's click", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    await t.advertiser("owner-b", 50_000_000n);
    const a = (await t.mint("owner-a", ["read", "manage", "ingest"])).secret;
    const b = (await t.mint("owner-b", ["ingest"])).secret;
    const { campaignId } = await t.liveCampaign(a);
    const clickId = await clickThrough(t, "viewer-1");
    const event = { clickId, eventType: "signup_completed", eventId: "order-1", occurredAt: new Date(t.now() + 60_000).toISOString(), valueMicros: "49000000", currency: "USD" };
    t.advance(120_000);

    const first = await t.post(a, "/conversions", event);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ accepted: true, deduped: false, campaignId, test: false });
    const retry = await t.post(a, "/conversions", event);
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ accepted: true, deduped: true, campaignId, test: false });

    const otherClick = await clickThrough(t, "viewer-2");
    const reused = await t.post(a, "/conversions", { ...event, clickId: otherClick });
    expect(reused.status).toBe(409);
    expect(((await reused.json()) as Json)["error"]).toBe("duplicate_event_id");

    const stolen = await t.post(b, "/conversions", { ...event, eventId: "b-1" });
    expect(stolen.status).toBe(404);
    expect(((await stolen.json()) as Json)["error"]).toBe("unknown_click");

    const late = await t.post(a, "/conversions", { ...event, eventId: "late", occurredAt: new Date(NOW + 31 * DAY).toISOString() });
    expect(late.status).toBe(422);
    expect((await t.post(a, "/conversions", { ...event, eventId: "x", occurredAt: "yesterday" })).status).toBe(400);
    expect((await t.post(a, "/conversions", { ...event, eventId: "x", clickId: "c1_short" })).status).toBe(400);
    expect((await t.post(a, "/conversions", { ...event, eventId: "x", currency: undefined })).status).toBe(400);

    const list = await (await t.call(a, "/reporting/conversions")).json() as Json;
    expect(list["conversions"]).toHaveLength(1);
    expect(list["conversions"][0]).toMatchObject({ eventId: "order-1", campaignId, valueMicros: "49000000", currency: "USD", test: false });
  });

  it("never moves money", async () => {
    const t = setup();
    const advertiserId = await t.advertiser("owner-a", 50_000_000n);
    const a = (await t.mint("owner-a", ["manage", "ingest"])).secret;
    await t.liveCampaign(a);
    const clickId = await clickThrough(t, "viewer-1");
    const before = await t.store.getAdvertiser(advertiserId);
    const balance = await t.store.getBalance("viewer-1");
    for (let i = 0; i < 5; i += 1) await t.post(a, "/conversions", { clickId, eventType: "purchase", eventId: `p-${i}`, occurredAt: new Date(t.now()).toISOString(), valueMicros: "1000000000", currency: "USD" });
    expect(await t.store.getAdvertiser(advertiserId)).toEqual(before);
    expect(await t.store.getBalance("viewer-1")).toEqual(balance);
  });
});

describe("rate limit", () => {
  it("allows 120 requests a minute per key, then 429 with Retry-After, and counts keys apart", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const one = (await t.mint("owner-a", ["read"])).secret;
    const two = (await t.mint("owner-a", ["read"])).secret;
    t.advance(30_000 - (t.now() % 60_000));
    for (let i = 0; i < 120; i += 1) expect((await t.call(one, "/placements")).status).toBe(200);
    const limited = await t.call(one, "/placements");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("30");
    expect(((await limited.json()) as Json)["error"]).toBe("rate_limited");
    expect((await t.call(two, "/placements")).status).toBe(200);
    t.advance(30_000);
    expect((await t.call(one, "/placements")).status).toBe(200);
  });
});

describe("reports", () => {
  it("by campaign are the portal's own numbers, by card add up to them, and CSV matches", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const key = (await t.mint("owner-a", ["read", "manage", "ingest"])).secret;
    const { campaignId, cardId } = await t.liveCampaign(key);
    for (const viewer of ["v1", "v2", "v3"]) {
      const [card] = await t.serve(viewer);
      await t.web(viewer, "/v1/receipts", { method: "POST", body: JSON.stringify({ receipts: [{ receiptId: `r-${viewer}`, creativeId: card!["creativeId"], shownAt: t.now() - 9000, dwellMs: 8000, themeKind: "dark", outcome: "impression" }] }) });
    }
    const portal = await (await t.web("owner-a", "/v1/portal/series?days=30")).json() as Json[];
    expect(portal.length).toBeGreaterThan(0);
    const byCampaign = await (await t.call(key, "/reporting/delivery")).json() as Json;
    expect(byCampaign["rows"].map((row: Json) => ({ day: row["day"], campaignId: row["campaignId"], impressions: row["impressions"], clicks: row["clicks"], spentMicros: row["spendMicros"] })))
      .toEqual(portal.map((point) => ({ day: point["day"], campaignId: point["campaignId"], impressions: point["impressions"], clicks: point["clicks"], spentMicros: point["spentMicros"] })));
    const byCard = await (await t.call(key, "/reporting/delivery?groupBy=card")).json() as Json;
    expect(byCard["rows"][0]).toMatchObject({ campaignId, cardId, cardHeadline: "Ship faster" });
    expect(byCard["totals"]).toEqual(byCampaign["totals"]);

    const csv = await t.call(key, "/reporting/delivery?format=csv");
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const lines = (await csv.text()).replace(/^﻿/, "").split("\r\n");
    expect(lines[0]).toBe('"day","campaignId","campaignName","impressions","clicks","spendMicros","ctr","conversions","conversionValueMicros"');
    expect(lines).toHaveLength(1 + byCampaign["rows"].length);

    const placement = await t.call(key, "/reporting/delivery?groupBy=placement");
    expect(placement.status).toBe(400);
    expect(((await placement.json()) as Json)["error"]).toBe("unsupported_group_by");
    expect((await t.call(key, "/reporting/delivery?from=2026-01-01&to=2026-12-31")).status).toBe(200);
    expect((await t.call(key, "/reporting/delivery?from=2025-01-01&to=2026-12-31")).status).toBe(400);
    expect((await t.call(key, "/reporting/delivery?from=2026-02-30")).status).toBe(400);
  });

  it("guards CSV against formulas in names an advertiser typed", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const key = (await t.mint("owner-a", ["read", "manage", "ingest"])).secret;
    const { campaignId } = await t.liveCampaign(key);
    const clickId = await clickThrough(t, "viewer-1");
    await t.post(key, "/conversions", { clickId, eventType: "signup", eventId: "=HYPERLINK(\"x\")", occurredAt: new Date(t.now()).toISOString() });
    const text = await (await t.call(key, "/reporting/conversions?format=csv")).text();
    expect(text).toContain(`"'=HYPERLINK(""x"")"`);
    expect(campaignId).toBeTruthy();
  });

  it("pages conversions with a cursor, newest first", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const key = (await t.mint("owner-a", ["read", "manage", "ingest"])).secret;
    await t.liveCampaign(key);
    const clickId = await clickThrough(t, "viewer-1");
    for (let i = 0; i < 5; i += 1) await t.post(key, "/conversions", { clickId, eventType: "step", eventId: `e-${i}`, occurredAt: new Date(t.now() + i * 1000).toISOString() });
    t.advance(10_000);
    const first = await (await t.call(key, "/reporting/conversions?limit=2")).json() as Json;
    expect(first["conversions"].map((row: Json) => row["eventId"])).toEqual(["e-4", "e-3"]);
    const second = await (await t.call(key, `/reporting/conversions?limit=2&cursor=${first["nextCursor"]}`)).json() as Json;
    expect(second["conversions"].map((row: Json) => row["eventId"])).toEqual(["e-2", "e-1"]);
    const third = await (await t.call(key, `/reporting/conversions?limit=2&cursor=${second["nextCursor"]}`)).json() as Json;
    expect(third["conversions"].map((row: Json) => row["eventId"])).toEqual(["e-0"]);
    expect(third["nextCursor"]).toBeNull();
    expect((await t.call(key, "/reporting/conversions?cursor=garbage")).status).toBe(400);
  });
});

describe("MCP", () => {
  const rpc = (t: ReturnType<typeof setup>, secret: string, message: unknown, headers: Record<string, string> = {}) =>
    t.call(secret, "/mcp", { method: "POST", body: typeof message === "string" ? message : JSON.stringify(message), headers: { accept: "application/json, text/event-stream", ...headers } });

  it("initializes statelessly and lists only the tools the key's scopes allow", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const read = (await t.mint("owner-a", ["read"])).secret;
    const manage = (await t.mint("owner-a", ["manage"])).secret;
    const init = await (await rpc(t, read, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } })).json() as Json;
    expect(init["result"]["protocolVersion"]).toBe("2025-06-18");
    expect(init["result"]["capabilities"]).toEqual({ tools: { listChanged: false } });
    expect((await rpc(t, read, { jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
    const readTools = ((await (await rpc(t, read, { jsonrpc: "2.0", id: 2, method: "tools/list" })).json()) as Json)["result"]["tools"].map((tool: Json) => tool["name"]);
    expect(readTools).toEqual(["get_account", "get_billing", "list_placements", "list_campaigns", "get_campaign", "get_delivery_report", "list_conversions"]);
    const manageTools = ((await (await rpc(t, manage, { jsonrpc: "2.0", id: 3, method: "tools/list" })).json()) as Json)["result"]["tools"].map((tool: Json) => tool["name"]);
    expect(manageTools).toEqual(["create_campaign", "update_campaign", "pause_campaign", "resume_campaign", "create_card"]);
    expect(manageTools.some((name: string) => /key|top|pay|checkout/.test(name))).toBe(false);
  });

  it("runs tools with the REST rules: scope, ownership and the same answers", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    await t.advertiser("owner-b", 50_000_000n);
    const a = (await t.mint("owner-a", ["read", "manage"])).secret;
    const bRead = (await t.mint("owner-b", ["read"])).secret;
    const { campaignId } = await t.liveCampaign(a);

    const got = await (await rpc(t, a, { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_campaign", arguments: { campaignId } } })).json() as Json;
    expect(got["result"]["isError"]).toBeUndefined();
    expect(got["result"]["structuredContent"]["campaign"]["campaignId"]).toBe(campaignId);

    const theirs = await (await rpc(t, bRead, { jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "get_campaign", arguments: { campaignId } } })).json() as Json;
    expect(theirs["result"]).toMatchObject({ isError: true, structuredContent: { error: "not_found" } });
    const scope = await (await rpc(t, bRead, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "pause_campaign", arguments: { campaignId } } })).json() as Json;
    expect(scope["result"]).toMatchObject({ isError: true, structuredContent: { error: "insufficient_scope" } });
    expect((await t.store.getCampaign(campaignId))!.status).toBe("active");

    const paused = await (await rpc(t, a, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "pause_campaign", arguments: { campaignId } } })).json() as Json;
    expect(paused["result"]["structuredContent"]["campaign"]["status"]).toBe("paused");
    const unknown = await (await rpc(t, a, { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "mint_key", arguments: {} } })).json() as Json;
    expect(unknown["error"]["code"]).toBe(-32602);
  });

  it("is stateless HTTP: POST only, one message, at most 64 KiB", async () => {
    const t = setup();
    await t.advertiser("owner-a");
    const read = (await t.mint("owner-a", ["read"])).secret;
    expect((await t.call(read, "/mcp")).status).toBe(405);
    expect((await t.call(read, "/mcp", { method: "DELETE" })).status).toBe(405);
    expect((await rpc(t, read, [{ jsonrpc: "2.0", id: 1, method: "ping" }])).status).toBe(400);
    expect((await rpc(t, read, "{not json")).status).toBe(400);
    expect((await rpc(t, read, JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping", params: { pad: "x".repeat(70_000) } }))).status).toBe(413);
    expect((await rpc(t, read, { jsonrpc: "2.0", id: 1, method: "ping" }, { "mcp-protocol-version": "1999-01-01" })).status).toBe(400);
    expect(await (await rpc(t, read, { jsonrpc: "2.0", id: 9, method: "ping" })).json()).toEqual({ jsonrpc: "2.0", id: 9, result: {} });
    const unauthorized = await t.handle(new Request("https://adcode.test/v1/advertiser-api/mcp", { method: "POST", body: "{}" }));
    expect(unauthorized.status).toBe(401);
  });
});

describe("secrets", () => {
  it("never reach a log line", async () => {
    const t = setup();
    await t.advertiser("owner-a", 50_000_000n);
    const key = await t.mint("owner-a", ["read", "manage", "ingest"]);
    const test = await t.mint("owner-a", ["ingest"], "test");
    await t.liveCampaign(key.secret);
    await clickThrough(t, "viewer-1");
    await t.call(key.secret, "/reporting/delivery");
    await t.call(test.secret, "/campaigns");
    await t.call(`${key.secret}x`, "/account");
    const printed = logs.join("\n");
    expect(printed).not.toContain(key.secret.slice(7));
    expect(printed).not.toContain(test.secret.slice(12));
  });
});
