import { advertiserCostMicros, formatMicros } from "./money.ts";
import type { ServingConfig, Store } from "./store.ts";

export interface DemandView {
  clearingCpmMicros: string;
  activeCampaigns: number;
  demandLevel: "low" | "medium" | "high";
  floorCpmMicros: string;
  asOf: number;
  history: Array<{ at: number; clearingCpmMicros: string }>;
}

/**
 * The flat CPM rate for every campaign that can serve right now: an active, funded
 * advertiser, budget left for one more view at the flat rate, and an approved card.
 * A campaign still marked active after its budget is spent serves nothing, so it is not counted.
 */
export async function servableBids(store: Store, config: ServingConfig): Promise<bigint[]> {
  const rates: bigint[] = [];
  const flatCost = advertiserCostMicros(config.floorCpmMicros);

  for (const advertiser of await store.listAdvertisers()) {
    if (
      advertiser.status !== "active" ||
      advertiser.fundedMicros <= 0n ||
      advertiser.fundedMicros < advertiser.reservedMicros
    ) {
      continue;
    }
    for (const campaign of await store.campaignsForAdvertiser(advertiser.advertiserId)) {
      if (campaign.status !== "active") continue;
      const spent = await store.getSpend(campaign.campaignId);
      if (campaign.budgetMicros - spent < flatCost) continue;
      if (!(await store.creativesForCampaign(campaign.campaignId)).some((creative) => creative.status === "approved")) continue;
      rates.push(config.floorCpmMicros);
    }
  }
  return rates;
}

export async function readDemand(store: Store, now: number): Promise<DemandView> {
  const [config, history] = await Promise.all([
    store.getConfig(),
    store.marketPriceHistory(now - 24 * 60 * 60 * 1000),
  ]);
  const active = await servableBids(store, config);
  const activeCampaigns = active.length;

  return {
    // Fixed flat rate: no bidding or auction clearing price.
    clearingCpmMicros: formatMicros(config.floorCpmMicros),
    activeCampaigns,
    demandLevel: activeCampaigns >= 5 ? "high" : activeCampaigns >= 2 ? "medium" : "low",
    floorCpmMicros: formatMicros(config.floorCpmMicros),
    asOf: now,
    history: history.map((point) => ({
      at: point.at,
      clearingCpmMicros: formatMicros(point.clearingCpmMicros),
    })),
  };
}
