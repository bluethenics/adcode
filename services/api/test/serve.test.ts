import { describe, it, expect, beforeEach } from "vitest";
import { handleServe } from "../src/serve.ts";
import { createMemoryStore, DEFAULT_CONFIG } from "../src/memoryStore.ts";

let store: ReturnType<typeof createMemoryStore>;
let counter = 0;
const deps = () => ({
  store,
  clock: { now: () => 5_000 },
  ids: { next: (p: string) => `${p}-${++counter}` },
  random: () => 0,
});

beforeEach(async () => {
  counter = 0;
  store = createMemoryStore();
  await store.putCampaign({
    campaignId: "camp-1",
    advertiserId: "adv-1",
    name: "camp-1 campaign",
    createdAt: 0,
    cpmMicros: 8_000_000n,
    budgetMicros: 1_000_000n,
    targetTags: ["lang:rust"],
    status: "active",
  });
  await store.putCreative({
    creativeId: "c-1",
    campaignId: "camp-1",
    advertiser: "Acme",
    headline: "Ship faster",
    body: "A tool for Rust teams",
    clickUrl: "https://acme.test/x",
    logoLight: "https://cdn.test/l.png",
    logoDark: "https://cdn.test/d.png",
    status: "approved",
  });
});

describe("handleServe", () => {
  it("returns a matching creative", async () => {
    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(res.creatives).toHaveLength(1);
    expect(res.creatives[0]?.creativeId).toBe("c-1");
    expect(res.creatives[0]?.headline).toBe("Ship faster");
  });

  it("writes a serve record, so the matching receipt can later be trusted", async () => {
    await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(await store.findServe("u-1", "c-1", 5_500)).not.toBeNull();
  });

  it("snapshots the flat rate on the serve record regardless of legacy bids", async () => {
    await store.putCampaign({
      campaignId: "camp-2",
      advertiserId: "adv-2",
      name: "runner-up",
      createdAt: 0,
      cpmMicros: 5_000_000n,
      budgetMicros: 1_000_000n,
      targetTags: ["lang:rust"],
      status: "active",
    });

    await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    const serve = await store.findServe("u-1", "c-1", 5_500);

    expect(serve).toMatchObject({
      maxBidCpmMicros: DEFAULT_CONFIG.floorCpmMicros,
      clearingCpmMicros: DEFAULT_CONFIG.floorCpmMicros,
      costMicros: DEFAULT_CONFIG.floorCpmMicros / 1_000n,
    });
  });

  it("gives that record a TTL from config", async () => {
    await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    const beyondTtl = 5_000 + DEFAULT_CONFIG.serveTtlMs + 1;
    expect(await store.findServe("u-1", "c-1", beyondTtl)).toBeNull();
  });

  it("records only one slot's winner even when older clients request ten cards", async () => {
    await store.putCampaign({
      campaignId: "camp-2",
      advertiserId: "adv-2",
      name: "runner-up",
      createdAt: 0,
      cpmMicros: 5_000_000n,
      budgetMicros: 1_000_000n,
      targetTags: ["lang:rust"],
      status: "active",
    });
    await store.putCreative({
      ...(await store.getCreative("c-1"))!,
      creativeId: "c-2",
      campaignId: "camp-2",
    });

    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 10 });

    expect(res.creatives.map((creative) => creative.creativeId)).toEqual(["c-1"]);
    expect(await store.findServe("u-1", "c-1", 5_500)).toMatchObject({
      clearingCpmMicros: DEFAULT_CONFIG.floorCpmMicros,
      costMicros: DEFAULT_CONFIG.floorCpmMicros / 1_000n,
    });
    expect(await store.findServe("u-1", "c-2", 5_500)).toBeNull();
  });

  it("backfills the single slot when the highest bidder has no approved creative", async () => {
    await store.putCampaign({
      campaignId: "camp-2",
      advertiserId: "adv-2",
      name: "no artwork",
      createdAt: 0,
      cpmMicros: 9_000_000n,
      budgetMicros: 1_000_000n,
      targetTags: ["lang:rust"],
      status: "active",
    });

    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });

    expect(res.creatives.map((creative) => creative.creativeId)).toEqual(["c-1"]);
    expect(await store.findServe("u-1", "c-1", 5_500)).not.toBeNull();
  });

  it("gives every eligible advertiser an equal share regardless of bids or campaign count", async () => {
    // adv-1 already has camp-1; give adv-1 two extra campaigns and adv-2 only one campaign with a lower bid.
    await store.putCampaign({
      ...(await store.getCampaign("camp-1"))!,
      campaignId: "camp-1b",
      advertiserId: "adv-1",
      cpmMicros: 9_000_000n,
    });
    await store.putCreative({ ...(await store.getCreative("c-1"))!, creativeId: "c-1b", campaignId: "camp-1b" });
    await store.putCampaign({
      ...(await store.getCampaign("camp-1"))!,
      campaignId: "camp-1c",
      advertiserId: "adv-1",
      cpmMicros: 9_000_000n,
    });
    await store.putCreative({ ...(await store.getCreative("c-1"))!, creativeId: "c-1c", campaignId: "camp-1c" });

    await store.putCampaign({
      ...(await store.getCampaign("camp-1"))!,
      campaignId: "camp-2",
      advertiserId: "adv-2",
      cpmMicros: 500_000n, // even below legacy floor
    });
    await store.putCreative({ ...(await store.getCreative("c-1"))!, creativeId: "c-2", campaignId: "camp-2" });

    const byAdvertiser = new Map<string, number>();
    const byCreative = new Map<string, number>();
    for (let draw = 0; draw < 300; draw += 1) {
      const res = await handleServe({ ...deps(), random: () => draw / 300 }, draw === 250 ? "u-1" : `u-${draw + 1000}`, {
        tags: ["lang:rust"], themeKind: "dark", count: 10,
      });
      expect(res.creatives).toHaveLength(1);
      const id = res.creatives[0]!.creativeId;
      byCreative.set(id, (byCreative.get(id) ?? 0) + 1);
      const adv = id === "c-2" ? "adv-2" : "adv-1";
      byAdvertiser.set(adv, (byAdvertiser.get(adv) ?? 0) + 1);
    }

    // Equal 50/50 split between advertisers even though adv-1 has 3 campaigns and higher bids.
    expect(Object.fromEntries(byAdvertiser)).toEqual({ "adv-1": 150, "adv-2": 150 });
    expect(Object.fromEntries(byCreative)).toEqual({ "c-1": 50, "c-1b": 50, "c-1c": 50, "c-2": 150 });
    expect(await store.findServe("u-1", "c-2", 5_500)).toMatchObject({
      campaignId: "camp-2",
      maxBidCpmMicros: DEFAULT_CONFIG.floorCpmMicros,
      clearingCpmMicros: DEFAULT_CONFIG.floorCpmMicros,
      costMicros: DEFAULT_CONFIG.floorCpmMicros / 1_000n,
    });
    for (const id of ["camp-1", "camp-1b", "camp-1c", "camp-2"]) {
      expect(await store.getSpend(id)).toBe(0n);
    }
  });

  it("rotates across all approved creatives within a campaign instead of only serving the first", async () => {
    const base = (await store.getCreative("c-1"))!;
    await store.putCreative({ ...base, creativeId: "c-2", headline: "Second message" });
    await store.putCreative({ ...base, creativeId: "c-3", headline: "Third message" });

    const counts = new Map<string, number>();
    for (let draw = 0; draw < 90; draw += 1) {
      const res = await handleServe({ ...deps(), random: () => draw / 90 }, `u-${draw}`, {
        tags: ["lang:rust"], themeKind: "dark", count: 1,
      });
      const id = res.creatives[0]!.creativeId;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    expect(Object.fromEntries(counts)).toEqual({ "c-1": 30, "c-2": 30, "c-3": 30 });
  });

  it("rewrites external https logos onto the asset origin so desktop validation never drops them", async () => {
    const res = await handleServe(
      { ...deps(), assetOrigin: "https://adcode.bluethenics.com" },
      "u-1",
      { tags: ["lang:rust"], themeKind: "dark", count: 1 },
    );
    expect(res.creatives[0]?.logoLight).toBe("https://adcode.bluethenics.com/assets/creative_c-1_light.png");
    expect(res.creatives[0]?.logoDark).toBe("https://adcode.bluethenics.com/assets/creative_c-1_dark.png");
  });

  it("does not burn the serve pace window when no campaign matches", async () => {
    const empty = await handleServe(deps(), "u-pace", { tags: ["lang:php"], themeKind: "dark", count: 1 });
    expect(empty.creatives).toEqual([]);
    // Immediately afterwards, once workspace tags match, the user still gets a card.
    const matched = await handleServe(deps(), "u-pace", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(matched.creatives.map((c) => c.creativeId)).toEqual(["c-1"]);
  });

  it("shares delivery only among funded, matching, live campaigns with approved artwork", async () => {
    const original = (await store.getCampaign("camp-1"))!;
    const creative = (await store.getCreative("c-1"))!;
    const ineligible = [
      { ...original, campaignId: "paused", status: "paused" as const },
      { ...original, campaignId: "spent", budgetMicros: 0n },
      { ...original, campaignId: "insufficient", budgetMicros: 1n },
      { ...original, campaignId: "unmatched", targetTags: ["lang:php"] },
      { ...original, campaignId: "pending" },
    ];
    for (const campaign of ineligible) {
      await store.putCampaign(campaign);
      await store.putCreative({
        ...creative,
        creativeId: campaign.campaignId,
        campaignId: campaign.campaignId,
        status: campaign.campaignId === "pending" ? "pending" : "approved",
      });
    }

    for (const [index, draw] of [0, 0.5, 0.999999].entries()) {
      const res = await handleServe({ ...deps(), random: () => draw }, index === 0 ? "u-1" : `u-${index + 1}`, {
        tags: ["lang:rust"], themeKind: "dark", count: 10,
      });
      expect(res.creatives.map((card) => card.creativeId)).toEqual(["c-1"]);
    }
    for (const campaign of ineligible) {
      expect(await store.findServe("u-1", campaign.campaignId, 5_500)).toBeNull();
    }
  });

  it("reports the same TTL to the client that it enforces", async () => {
    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(res.creatives[0]?.ttlMs).toBe(DEFAULT_CONFIG.serveTtlMs);
  });

  it("serves nothing when the kill switch is on", async () => {
    await store.putConfig({ ...DEFAULT_CONFIG, killSwitch: true });
    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(res.creatives).toEqual([]);
  });

  it("writes no serve record when the kill switch is on", async () => {
    await store.putConfig({ ...DEFAULT_CONFIG, killSwitch: true });
    await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(await store.findServe("u-1", "c-1", 5_500)).toBeNull();
  });

  it("serves nothing when no campaign matches the tags", async () => {
    const res = await handleServe(deps(), "u-1", { tags: ["lang:php"], themeKind: "dark", count: 1 });
    expect(res.creatives).toEqual([]);
  });

  it("skips a campaign with no approved creative", async () => {
    await store.putCreative({
      creativeId: "c-1",
      campaignId: "camp-1",
      advertiser: "Acme",
      headline: "Ship faster",
      body: null,
      clickUrl: "https://acme.test/x",
      logoLight: "https://cdn.test/l.png",
      logoDark: "https://cdn.test/d.png",
      status: "pending",
    });
    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(res.creatives).toEqual([]);
  });

  it("never exceeds the count asked for", async () => {
    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 0 });
    expect(res.creatives).toEqual([]);
  });

  it("serves nothing to a campaign that has exhausted its budget", async () => {
    await store.addSpend("camp-1", 1_000_000n);
    const res = await handleServe(deps(), "u-1", { tags: ["lang:rust"], themeKind: "dark", count: 1 });
    expect(res.creatives).toEqual([]);
  });
});
