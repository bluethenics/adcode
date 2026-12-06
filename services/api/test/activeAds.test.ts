import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { handleAdminActiveAds } from "../src/admin.ts";

const NOW = 1_800_000_000_000;
const clock = { now: () => NOW };

describe("Admin > Ads > Active ads", () => {
  it("lists live campaigns only, with their cards and what holds one back", async () => {
    const store = createMemoryStore();
    await store.putAdvertiser({ advertiserId: "adv-1", name: "Ada Co", ownerUids: ["ada"], status: "active", fundedMicros: 5_000_000n, reservedMicros: 0n, createdAt: NOW - 100 });
    const campaign = (campaignId: string, status: "active" | "paused", createdAt: number) =>
      store.putCampaign({ campaignId, advertiserId: "adv-1", name: campaignId, createdAt, cpmMicros: 2_000_000n, budgetMicros: 1_000_000n, targetTags: [], status });
    await campaign("live", "active", NOW - 50);
    await campaign("waiting", "active", NOW - 10);
    await campaign("paused", "paused", NOW - 5);
    const card = (creativeId: string, campaignId: string, status: "approved" | "pending" | "rejected") => store.putCreative({
      creativeId, campaignId, advertiser: "Ada Co", headline: `Card ${creativeId}`, body: null, clickUrl: "https://ada.example/", logoLight: "", logoDark: "", status,
    });
    await card("k1", "live", "approved");
    await card("k2", "live", "rejected");
    await card("k3", "waiting", "pending");

    const { countedAt, ads } = await handleAdminActiveAds({ store, clock } as never, "admin");
    expect(countedAt).toBe(NOW);
    expect(ads.map((ad) => ad.campaign.campaignId)).toEqual(["waiting", "live"]);
    expect(ads[1]!.blocked).toBeNull();
    expect(ads[1]!.creatives.map((creative) => creative.creativeId)).toEqual(["k1"]);
    expect(ads[1]!.leftMicros).toBe("1000000");
    expect(ads[0]!.blocked).toBe("no-approved-card");
  });
});
