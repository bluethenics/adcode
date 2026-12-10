/**
 * Which campaigns may be served, at the flat network rate.
 *
 * Pure: takes candidates and returns eligible campaigns priced at the flat CPM rate.
 * Every active, matching, funded campaign has equal priority regardless of legacy bid values.
 */
import { advertiserCostMicros } from "./money.ts";
import type { CampaignRecord } from "./store.ts";
import { campaignMatches } from "./regions.ts";

export interface Candidate {
  campaign: CampaignRecord;
  spentMicros: bigint;
}

export interface AuctionInput {
  candidates: readonly Candidate[];
  tags: readonly string[];
  count: number;
  /** Flat CPM rate applied to every served impression. */
  floorCpmMicros: bigint;
  /** Kept for wire/signature compatibility; unused under flat-rate equal-priority serving. */
  incrementCpmMicros: bigint;
  tieSeed: string;
}

export interface AuctionWinner {
  campaign: CampaignRecord;
  maxBidCpmMicros: bigint;
  clearingCpmMicros: bigint;
  costMicros: bigint;
}

function hashSeed(value: string): number {
  let hash = 2_166_136_261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return hash >>> 0;
}

function eligibleCandidates(
  candidates: readonly Candidate[],
  tags: readonly string[],
  flatRateCpmMicros?: bigint,
): Candidate[] {
  return candidates.filter(({ campaign, spentMicros }) => {
    if (campaign.status !== "active") return false;

    // Context tags any-of, and regions required on top: see `regions.ts`.
    if (!campaignMatches(campaign.targetTags, tags)) return false;

    const rateCpmMicros = flatRateCpmMicros ?? campaign.cpmMicros;
    const remaining = campaign.budgetMicros - spentMicros;
    return remaining >= advertiserCostMicros(rateCpmMicros) && remaining > 0n;
  });
}

function rotateDeterministically(candidates: Candidate[], tieSeed: string): Candidate[] {
  const ordered = [...candidates].sort((a, b) => a.campaign.campaignId.localeCompare(b.campaign.campaignId));
  if (ordered.length < 2) return ordered;
  const offset = hashSeed(tieSeed) % ordered.length;
  return [...ordered.slice(offset), ...ordered.slice(0, offset)];
}

/**
 * Equal-priority, flat-rate selection for one serving batch.
 *
 * Bidding has been removed: every active, matching, funded campaign is eligible
 * regardless of its stored CPM and is billed at the flat network rate (`floorCpmMicros`).
 */
export function runAuction(input: AuctionInput): AuctionWinner[] {
  if (input.count <= 0) return [];

  const eligible = rotateDeterministically(
    eligibleCandidates(input.candidates, input.tags, input.floorCpmMicros),
    input.tieSeed,
  );

  const flatRate = input.floorCpmMicros;
  const costMicros = advertiserCostMicros(flatRate);

  return eligible.slice(0, input.count).map(({ campaign }) => ({
    campaign,
    maxBidCpmMicros: flatRate,
    clearingCpmMicros: flatRate,
    costMicros,
  }));
}

export function selectCampaigns(
  candidates: readonly Candidate[],
  tags: readonly string[],
  count: number,
): CampaignRecord[] {
  if (count <= 0) return [];

  const eligible = eligibleCandidates(candidates, tags);
  eligible.sort((a, b) => a.campaign.campaignId.localeCompare(b.campaign.campaignId));

  return eligible.slice(0, count).map((c) => c.campaign);
}
