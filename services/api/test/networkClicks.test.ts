import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { SPONSORED_CLICKS_PER_MINUTE, clickThroughRate, createMemoryNetworkClickStore, parseNetworkClick } from "../src/networkClicks.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 10, 29, 12);
const DAY = 86_400_000;
const verifier: TokenVerifier = { async verify(token) { return { uid: token, claims: { email: `${token}@example.com`, email_verified: true } }; } };

describe("network clicks", () => {
  it("reads a card id of a known shape and a known network only", () => {
    expect(parseNetworkClick({ cardId: "card_0123456789", network: "imprezia", layout: "banner" })).toEqual({ cardId: "card_0123456789", network: "imprezia", layout: "banner" });
    expect(parseNetworkClick({ cardId: "card_0123456789", network: "gravity" })?.layout).toBe("reply");
    expect(parseNetworkClick({ cardId: "card_0123456789", network: "evil" })).toBeNull();
    expect(parseNetworkClick({ cardId: "short", network: "zeekend" })).toBeNull();
    expect(parseNetworkClick({ cardId: "<script>alert(1)</script>", network: "zeekend" })).toBeNull();
  });

  it("counts each card's click once, per network, for the last day and week", async () => {
    const clicks = createMemoryNetworkClickStore();
    expect(await clicks.record({ cardId: "card_aaaaaaaa", network: "imprezia", layout: "banner" }, NOW)).toBe(true);
    expect(await clicks.record({ cardId: "card_aaaaaaaa", network: "imprezia", layout: "banner" }, NOW)).toBe(false);
    await clicks.record({ cardId: "card_bbbbbbbb", network: "imprezia", layout: "reply" }, NOW - 3 * DAY);
    await clicks.record({ cardId: "card_cccccccc", network: "gravity", layout: "banner" }, NOW - 8 * DAY);
    expect(await clicks.summary(NOW)).toEqual({ imprezia: { last1d: 1, last7d: 2 } });
  });

  it("works out click-through only when something was seen", () => {
    expect(clickThroughRate(3, 200)).toBe(0.015);
    expect(clickThroughRate(0, 0)).toBeNull();
  });
});

describe("POST /v1/sponsored/clicks", () => {
  const post = (api: (request: Request) => Promise<Response>, body: unknown, ip = "198.51.100.9") =>
    api(new Request("https://api.example.com/v1/sponsored/clicks", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify(body) }));

  it("counts a click without a sign-in, once per card, and paces each address", async () => {
    const store = createMemoryStore();
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier });
    expect(await (await post(api, { cardId: "card_0123456789", network: "imprezia", layout: "banner" })).json()).toEqual({ counted: true });
    expect(await (await post(api, { cardId: "card_0123456789", network: "imprezia", layout: "banner" })).json()).toEqual({ counted: false });
    expect((await post(api, { cardId: "card_0123456789", network: "nobody" })).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < SPONSORED_CLICKS_PER_MINUTE; i++) statuses.push((await post(api, { cardId: `card_x${String(i).padStart(8, "0")}`, network: "gravity" })).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it("shows clicks beside cards seen in the admin's network list", async () => {
    const store = createMemoryStore();
    await store.addAdmin({ email: "admin@example.com", addedAt: NOW, addedBy: "setup" });
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier, adtention: { publisherId: () => "pub_adcode" } });
    await post(api, { cardId: "card_0123456789", network: "imprezia", layout: "banner" });
    const list = await api(new Request("https://api.example.com/v1/admin/ad-networks", { headers: { authorization: "Bearer admin" } }));
    const body = await list.json() as { clicked: unknown; adtention: unknown; gravity: unknown };
    expect(body.clicked).toEqual({ imprezia: { last1d: 1, last7d: 1 } });
    expect(body.adtention).toEqual({ live: true, configured: true, subjectIsolation: false });
    // No Gravity key in this handler: live, but the panel says the key is missing.
    expect(body.gravity).toEqual({ live: true, configured: false });
  });
});
