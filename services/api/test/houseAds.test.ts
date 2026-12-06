/**
 * House ads (adNetworkConfig.ts, 2026-12-06): ADCode's own cards, shown only when nothing else
 * fills a slot, paying the person a tiny per-view amount from ADCode's side.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryStore, DEFAULT_CONFIG } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { handleServe } from "../src/serve.ts";
import { handleReceipts } from "../src/receipts.ts";
import { HOUSE_MAX_VIEW_PAYOUT_MICROS, parseAdNetworkConfig, type AdNetworkConfig } from "../src/adNetworkConfig.ts";
import type { TokenVerifier } from "../src/auth.ts";

const house: AdNetworkConfig = {
  id: "house-invite", name: "Invite a friend", provider: "house", enabled: true, priority: 90, viewPayoutMicros: "200", clickPayoutMicros: "0",
  house: { advertiser: "ADCode", headline: "Invite a friend to ADCode", body: "You both get a bonus.", clickUrl: "https://adcode.bluethenics.com/invite", logoLight: "https://adcode.bluethenics.com/images/adcode-house.png", logoDark: "https://adcode.bluethenics.com/images/adcode-house.png" },
};
const verifier: TokenVerifier = { async verify(token) { return { uid: token, claims: { email: `${token}@example.com`, email_verified: true } }; } };
let store: ReturnType<typeof createMemoryStore>;
let now: number;
let counter: number;
// No encryption key at all: a house ad needs none.
const deps = () => ({ store, clock: { now: () => now }, ids: { next: (prefix: string) => `${prefix}_${++counter}` }, encryptionKeys: () => [], random: () => 0 });
const ask = (uid = "u-1") => handleServe(deps(), uid, { tags: ["lang:rust"], themeKind: "dark", count: 1 });
const report = (uid: string, creativeId: string, outcome: "impression" | "click" = "impression") =>
  handleReceipts(deps(), uid, { receipts: [{ receiptId: `r-${++counter}`, creativeId, shownAt: now - 2_000, dwellMs: 1_500, themeKind: "dark", outcome }] });

beforeEach(async () => {
  store = createMemoryStore();
  now = Date.UTC(2026, 11, 6, 9);
  counter = 0;
  await store.addAdmin({ email: "admin@example.com", addedAt: now, addedBy: "setup" });
});

describe("house ad settings", () => {
  it("accepts a house ad with no key, view pay up to a tenth of a cent, and no click pay", () => {
    expect(parseAdNetworkConfig(house)).toEqual(house);
    expect(parseAdNetworkConfig({ ...house, viewPayoutMicros: String(HOUSE_MAX_VIEW_PAYOUT_MICROS + 1) })).toBeNull();
    expect(parseAdNetworkConfig({ ...house, clickPayoutMicros: "10" })).toBeNull();
    expect(parseAdNetworkConfig({ ...house, house: { ...house.house!, clickUrl: "http://adcode.bluethenics.com/invite" } })).toBeNull();
    expect(parseAdNetworkConfig({ ...house, house: { ...house.house!, headline: "" } })).toBeNull();
  });

  it("lets an admin switch one on without an API key", async () => {
    const api = createFetchHandler({ ...deps(), verifier, adNetworks: deps() });
    const response = await api(new Request("https://api.example.com/v1/admin/ad-networks", { method: "PUT", headers: { authorization: "Bearer admin", "content-type": "application/json" }, body: JSON.stringify(house) }));
    expect(response.status).toBe(200);
    expect((await store.adNetworks!.get("house-invite"))?.enabled).toBe(true);
  });
});

describe("house ads in empty slots", () => {
  it("fill a slot no advertiser wants, and pay the person their view once", async () => {
    await store.adNetworks!.put(house, "admin", now);
    const served = await ask();
    expect(served.creatives).toHaveLength(1);
    expect(served.creatives[0]).toMatchObject({ advertiser: "ADCode", headline: "Invite a friend to ADCode", clickUrl: "https://adcode.bluethenics.com/invite" });
    const id = served.creatives[0]!.creativeId;
    await report("u-1", id);
    await report("u-1", id);
    expect((await store.getBalance("u-1")).lifetimeMicros).toBe(200n);
  });

  it("never pay for a click", async () => {
    await store.adNetworks!.put(house, "admin", now);
    const id = (await ask()).creatives[0]!.creativeId;
    await report("u-1", id, "click");
    expect((await store.getBalance("u-1")).lifetimeMicros).toBe(0n);
  });

  it("give way to a paying advertiser", async () => {
    await store.adNetworks!.put(house, "admin", now);
    await store.putCampaign({ campaignId: "camp-1", advertiserId: "adv-1", name: "c", createdAt: 0, cpmMicros: 8_000_000n, budgetMicros: 1_000_000_000n, targetTags: ["lang:rust"], status: "active" });
    await store.putCreative({ creativeId: "c-1", campaignId: "camp-1", advertiser: "Acme", headline: "Ship", body: "Faster", clickUrl: "https://acme.test/x", logoLight: "https://cdn.test/l.png", logoDark: "https://cdn.test/d.png", status: "approved" });
    expect((await ask()).creatives[0]?.creativeId).toBe("c-1");
  });

  it("pay nothing to an account held in the earnings review, or past its daily views", async () => {
    await store.adNetworks!.put(house, "admin", now);
    await store.earningReviews!.flag({ uid: "held", reasons: ["too-fast"], email: null, domain: null, now, reopen: true });
    await report("held", (await ask("held")).creatives[0]!.creativeId);
    expect((await store.getBalance("held")).lifetimeMicros).toBe(0n);

    await store.putConfig({ ...DEFAULT_CONFIG, caps: { minIntervalMs: 60_000, dailyCap: 1 } });
    for (let index = 0; index < 3; index++) {
      await report("u-2", (await ask("u-2")).creatives[0]!.creativeId);
      now += 60_000;
    }
    expect((await store.getBalance("u-2")).lifetimeMicros).toBe(200n);
  });

  it("stay away while switched off", async () => {
    await store.adNetworks!.put({ ...house, enabled: false }, "admin", now);
    expect((await ask()).creatives).toEqual([]);
  });
});
