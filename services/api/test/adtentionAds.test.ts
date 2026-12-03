import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import {
  ADTENTION_LIVE, ADTENTION_REQUESTS_PER_MINUTE, ADTENTION_TEST_TEXT, adtentionCardId, adtentionStatus, parseAdtentionLineInput, requestAdtentionLine, safeAdtentionLine,
} from "../src/adtentionAds.ts";
import { parseNetworkImpression } from "../src/networkImpressions.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 10, 29, 12);
const verifier: TokenVerifier = { async verify(token) { return { uid: token, claims: { email: `${token}@example.com`, email_verified: true } }; } };
const SERVED = { ad_id: "c_acme", text: "Acme CI - ship on green \u001b[31m", impression_id: "imp_0123456789ab", click_url: "https://api.adtention.ai/v1/click/imp_0123456789ab", category: "devops", billable: true, credit: 0.0004, dedup: false };

/** A stand-in for api.adtention.ai: records what was asked and answers `reply`. */
function adtentionServer(reply: (url: URL, body: Record<string, unknown>) => Response) {
  const asked: { url: URL; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const body = typeof init?.body === "string" && init.body !== "" ? JSON.parse(init.body) as Record<string, unknown> : {};
    asked.push({ url, body });
    return reply(url, body);
  }) as typeof fetch;
  return { asked, fetchImpl };
}
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("ADtention lines", () => {
  it("is live, and reports so to the admin panel", () => {
    expect(ADTENTION_LIVE).toBe(true);
    expect(adtentionStatus(true)).toEqual({ live: true, configured: true, subjectIsolation: false });
    expect(adtentionStatus(true, false)).toEqual({ live: false, configured: true, subjectIsolation: false });
  });

  it("reads only a surface and a category from the app", () => {
    expect(parseAdtentionLineInput({ surface: "desktop", category: "devops" })).toEqual({ surface: "desktop", category: "devops" });
    expect(parseAdtentionLineInput({ surface: "web", category: "anything" })).toEqual({ surface: "web", category: "general" });
    expect(parseAdtentionLineInput({ surface: "tv", category: "web" })).toBeNull();
    expect(parseAdtentionLineInput(null)).toBeNull();
  });

  it("passes on only a fresh line with an https link, clipped to one line", () => {
    const line = { text: "Acme CI", clickUrl: "https://api.adtention.ai/v1/click/imp_1234", impressionId: "imp_1234", dedup: false };
    expect(safeAdtentionLine(line)).toEqual({ text: "Acme CI", clickUrl: line.clickUrl, impressionId: "imp_1234", test: false });
    // A replay is an impression the advertiser's numbers already have: not shown again.
    expect(safeAdtentionLine({ ...line, dedup: true })).toBeNull();
    expect(safeAdtentionLine({ ...line, clickUrl: "http://plain.example" })?.clickUrl).toBeNull();
    expect(safeAdtentionLine({ ...line, text: "  " })).toBeNull();
    expect(safeAdtentionLine({ ...line, impressionId: "../x" })).toBeNull();
    expect(safeAdtentionLine({ ...line, text: "a".repeat(400) })!.text.length).toBeLessThanOrEqual(180);
  });

  it("in test mode never calls ADtention: a test line for admins, nothing for anyone else", async () => {
    const server = adtentionServer(() => json(200, SERVED));
    const deps = { publisherId: () => "pub_adcode", fetch: server.fetchImpl, live: false };
    expect(await requestAdtentionLine(deps, { surface: "desktop", category: "devops" }, { isAdmin: true })).toEqual({ line: { text: ADTENTION_TEST_TEXT, clickUrl: null, impressionId: "imp_test", test: true }, status: "test" });
    expect(await requestAdtentionLine(deps, { surface: "desktop", category: "devops" }, { isAdmin: false })).toEqual({ line: null, status: "test" });
    expect(server.asked).toEqual([]);
  });

  it("live, sends ADtention only the publisher id, the category and a nonce - no subject", async () => {
    const server = adtentionServer(() => json(200, SERVED));
    const outcome = await requestAdtentionLine({ publisherId: () => "pub_adcode", fetch: server.fetchImpl, live: true }, { surface: "desktop", category: "devops" }, { isAdmin: false });
    expect(outcome.status).toBe("served");
    expect(outcome.line).toEqual({ text: "Acme CI - ship on green", clickUrl: SERVED.click_url, impressionId: "imp_0123456789ab", test: false });
    expect(server.asked).toHaveLength(1);
    const sent = JSON.stringify({ url: server.asked[0]!.url.href, body: server.asked[0]!.body });
    expect(sent).toContain("pub_adcode");
    expect(sent).toContain("devops");
    expect(sent).not.toContain("subject");
  });

  it("answers no line without a publisher id, with no inventory, or when ADtention fails", async () => {
    const none = adtentionServer(() => json(503, { error: "no_inventory" }));
    expect(await requestAdtentionLine({ publisherId: () => undefined, fetch: none.fetchImpl, live: true }, { surface: "web", category: "general" }, { isAdmin: true })).toEqual({ line: null, status: "off" });
    expect(none.asked).toEqual([]);
    expect((await requestAdtentionLine({ publisherId: () => "pub_adcode", fetch: none.fetchImpl, live: true }, { surface: "web", category: "general" }, { isAdmin: false })).line).toBeNull();
    const broken = (async () => { throw new Error("network down"); }) as unknown as typeof fetch;
    expect((await requestAdtentionLine({ publisherId: () => "pub_adcode", fetch: broken, live: true }, { surface: "web", category: "general" }, { isAdmin: false })).line).toBeNull();
  });

  it("counts a served line under an id no report can claim or be paid for", () => {
    const card = adtentionCardId("imp_0123456789ab");
    expect(card).toBe("slot_adt_imp_0123456789ab");
    expect(parseNetworkImpression({ slotId: card, network: "zeekend" })).toBeNull();
  });
});

describe("POST /v1/adtention/line", () => {
  const post = (api: (request: Request) => Promise<Response>, body: unknown, token: string | null = "person") =>
    api(new Request("https://api.example.com/v1/adtention/line", { method: "POST", headers: { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }));

  it("needs a signed-in account and a valid request", async () => {
    const api = createFetchHandler({ store: createMemoryStore(), clock: { now: () => NOW }, verifier });
    expect((await post(api, { surface: "desktop", category: "web" }, null)).status).toBe(401);
    expect((await post(api, { surface: "phone" })).status).toBe(400);
  });

  it("in test mode shows the test line to an administrator only, and paces each account", async () => {
    const store = createMemoryStore();
    await store.addAdmin({ email: "admin@example.com", addedAt: NOW, addedBy: "setup" });
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier, adtention: { publisherId: () => "pub_adcode", live: false } });
    expect(await (await post(api, { surface: "desktop", category: "web" }, "admin")).json()).toEqual({ line: { text: ADTENTION_TEST_TEXT, clickUrl: null, impressionId: "imp_test", test: true } });
    expect(await (await post(api, { surface: "desktop", category: "web" })).json()).toEqual({ line: null });
    const statuses: number[] = [];
    for (let i = 0; i < ADTENTION_REQUESTS_PER_MINUTE; i++) statuses.push((await post(api, { surface: "desktop", category: "web" })).status);
    expect(statuses.at(-1)).toBe(429);
    // A test line is never counted as an ad shown.
    expect((await store.networkImpressions!.summary(NOW)).total).toBe(0);
  });

  it("live, counts each served line once for the admin", async () => {
    const store = createMemoryStore();
    const server = adtentionServer(() => json(200, SERVED));
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier, adtention: { publisherId: () => "pub_adcode", fetch: server.fetchImpl, live: true } });
    const body = await (await post(api, { surface: "desktop", category: "devops" })).json() as { line: { impressionId: string } };
    expect(body.line.impressionId).toBe("imp_0123456789ab");
    const summary = await store.networkImpressions!.summary(NOW);
    expect(summary.byNetwork?.["adtention"]).toEqual({ last1d: 1, last7d: 1 });
  });

  it("live, never serves an administrator a real line", async () => {
    const store = createMemoryStore();
    await store.addAdmin({ email: "admin@example.com", addedAt: NOW, addedBy: "setup" });
    const server = adtentionServer(() => json(200, SERVED));
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier, adtention: { publisherId: () => "pub_adcode", fetch: server.fetchImpl } });
    expect(await (await post(api, { surface: "desktop", category: "web" }, "admin")).json()).toEqual({ line: { text: ADTENTION_TEST_TEXT, clickUrl: null, impressionId: "imp_test", test: true } });
    expect(server.asked).toHaveLength(0);
    expect((await store.networkImpressions!.summary(NOW)).total).toBe(0);
    // Everyone else gets ADtention's own line.
    expect(((await (await post(api, { surface: "desktop", category: "web" })).json()) as { line: { test: boolean } }).line.test).toBe(false);
    expect(server.asked).toHaveLength(1);
  });
});
