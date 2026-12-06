/**
 * ADCode's own cards are paced on the server (ownPace.ts, 2026-12-06): one paid serve per account
 * per minimum gap, a daily cap on paid views, a small daily cap on paid clicks, and nothing paid
 * to an account in the earnings review. Written after one account took ~6,300 paid serves in
 * eight hours and reported a click on nearly every one.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { handleServe } from "../src/serve.ts";
import { handleReceipts, OWN_REFUSED_FOR_REVIEW } from "../src/receipts.ts";
import { createMemoryStore, DEFAULT_CONFIG } from "../src/memoryStore.ts";
import { OWN_CLICKS_PER_DAY } from "../src/ownPace.ts";

let store: ReturnType<typeof createMemoryStore>;
let now = 0;
let counter = 0;
const deps = () => ({ store, clock: { now: () => now }, ids: { next: (p: string) => `${p}-${++counter}` }, random: () => 0 });
const ask = (uid = "u-1") => handleServe(deps(), uid, { tags: ["lang:rust"], themeKind: "dark", count: 1 });
const report = (uid: string, creativeId: string, outcome: "impression" | "click", shownAt = now) =>
  handleReceipts(deps(), uid, { receipts: [{ receiptId: `r-${++counter}`, creativeId, shownAt, dwellMs: 5_000, themeKind: "dark", outcome }] });

beforeEach(async () => {
  counter = 0;
  now = Date.UTC(2026, 11, 6, 9);
  store = createMemoryStore();
  await store.putConfig({ ...DEFAULT_CONFIG, caps: { minIntervalMs: 60_000, dailyCap: 3 } });
  await store.putCampaign({ campaignId: "camp-1", advertiserId: "adv-1", name: "c", createdAt: 0, cpmMicros: 8_000_000n, budgetMicros: 1_000_000_000n, targetTags: ["lang:rust"], status: "active" });
  await store.putCreative({ creativeId: "c-1", campaignId: "camp-1", advertiser: "Acme", headline: "Ship", body: "Faster", clickUrl: "https://acme.test/x", logoLight: "https://cdn.test/l.png", logoDark: "https://cdn.test/d.png", status: "approved" });
});

describe("paid serves", () => {
  it("gives one account one card per minimum gap, and others their own", async () => {
    expect((await ask()).creatives).toHaveLength(1);
    expect((await ask()).creatives).toEqual([]);
    expect((await ask("u-2")).creatives).toHaveLength(1);
    now += 60_000;
    expect((await ask()).creatives).toHaveLength(1);
  });
});

describe("paid receipts", () => {
  it("pays views up to the daily cap, then records the rest worth nothing to anybody", async () => {
    for (let index = 0; index < 4; index++) {
      expect((await ask()).creatives).toHaveLength(1);
      await report("u-1", "c-1", "impression");
      now += 60_000;
    }
    const balance = await store.getBalance("u-1");
    const paidOne = balance.lifetimeMicros / 3n;
    expect(balance.lifetimeMicros).toBe(paidOne * 3n);
    expect(paidOne).toBeGreaterThan(0n);
    // The advertiser paid for three views, not four.
    expect(await store.getSpend("camp-1")).toBe(paidOne * 3n * 2n);
  });

  it("pays a handful of clicks a day, not one per card", async () => {
    await store.putConfig({ ...DEFAULT_CONFIG, caps: { minIntervalMs: 60_000, dailyCap: 1000 } });
    for (let index = 0; index < OWN_CLICKS_PER_DAY + 3; index++) {
      await ask();
      await report("u-1", "c-1", "click");
      now += 60_000;
    }
    const paidClicks = (await store.listEntries("u-1", { limit: 500, cursor: null })).rows.filter((row) => row.kind === "click" && row.micros > 0n).length;
    expect(paidClicks).toBe(OWN_CLICKS_PER_DAY);
  });

  it("pays nothing to an account held in the earnings review", async () => {
    await store.earningReviews!.flag({ uid: "u-1", reasons: ["too-fast"], email: null, domain: null, now, reopen: true });
    await ask();
    await report("u-1", "c-1", "impression");
    expect((await store.getBalance("u-1")).lifetimeMicros).toBe(0n);
    expect(await store.getSpend("camp-1")).toBe(0n);
  });

  it("puts an account that keeps going past its limits into the review", async () => {
    await store.putConfig({ ...DEFAULT_CONFIG, caps: { minIntervalMs: 60_000, dailyCap: 1 } });
    for (let index = 0; index < OWN_REFUSED_FOR_REVIEW + 1; index++) {
      await ask("farm");
      await report("farm", "c-1", "impression");
      now += 60_000;
    }
    expect((await store.earningReviews!.get("farm"))?.reasons).toContain("too-fast");
  });
});
