/**
 * POST /v1/serve and /v1/serve/direct.
 *
 * Every returned creative also writes a `serves` record. That record is the only reason
 * a later receipt can be believed (spec §9), so the write is not optional bookkeeping -
 * it is the thing that makes the money path safe.
 */
import { serveAdNetwork, type AdNetworkRuntime } from "./adNetworks.ts";
import type { ServeRequestBody, ServeResponseBody, ServedCreative } from "./contract.ts";
import type { Clock, IdGen, ServingConfig, Store } from "./store.ts";
import { runAuction, type Candidate } from "./targeting.ts";
import { paidServeAllowed } from "./ownPace.ts";

/**
 * Ensure a creative's logo URL lives on ADCode's own asset origin when `assetOrigin` is known.
 *
 * The desktop app enforces exact-hostname equality on logo URLs; an external https URL
 * (such as one created through the advertiser API) is rewritten to the safe server-side
 * creative artwork proxy so every approved creative passes client validation.
 */
function servedLogoUrl(
  assetOrigin: string | undefined,
  creativeId: string,
  variant: "light" | "dark",
  url: string,
): string {
  if (assetOrigin === undefined) return url;
  try {
    const allowedHost = new URL(assetOrigin).hostname;
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && parsed.hostname === allowedHost) return url;
    if (parsed.protocol === "https:") {
      return `${assetOrigin.replace(/\/$/, "")}/assets/creative_${creativeId}_${variant}.png`;
    }
  } catch {
    // Fall through to original value if assetOrigin or url is not a full URL (e.g. unit tests).
  }
  return url;
}

export interface ServeDeps extends AdNetworkRuntime {
  firstPartyOnly?: boolean;
  store: Store;
  clock: Clock;
  ids: IdGen;
  /** Independent draw in [0, 1) for equal-share advertiser and creative delivery. */
  random?: () => number;
  /**
   * The link to hand the app instead of the card's own, for an advertiser who tracks conversions
   * (advertiserClicks.ts), or null to keep the card's link. Asked alongside the serve write, never
   * after it, and a failure keeps the card's link: tracking must never cost a serve.
   */
  trackClick?: (serve: { serveId: string; advertiserId: string; campaignId: string; creativeId: string; servedAt: number }) => Promise<string | null>;
}

export async function handleServe(
  deps: ServeDeps,
  uid: string,
  body: ServeRequestBody,
  /**
   * The serving config, when the caller already read it.
   *
   * `server.ts` reads it for the rate limiter on every request; re-reading it here
   * costs a full Supabase round trip on the path with the tightest budget. Serve has
   * to fit inside the editor's 3,000ms timeout and was measured at ~5,000ms, with
   * every one of its reads sequential - so each spared round trip is ~500ms back.
   */
  config?: ServingConfig,
): Promise<ServeResponseBody> {
  const effective = config ?? (await deps.store.getConfig());
  if (effective.killSwitch || body.count <= 0) return { creatives: [] };

  /*
   * The queue drain and the candidate read are independent - a queued test skips
   * normal selection, and normal selection never reads the queue - so they go out
   * together rather than as two sequential round trips.
   *
   * `paidServeAllowed` is checked only once we know a paid card can actually be
   * served, so an empty fetch (e.g. on startup before workspace tags load) never
   * burns the account's serve window.
   */
  const [testCreativeId, campaigns] = await Promise.all([
    deps.store.takeTestServe(uid),
    deps.store.activeCampaignsFor(body.tags),
  ]);

  if (testCreativeId !== null) {
    const creative = await deps.store.getCreative(testCreativeId);
    if (creative !== null) {
      const at = deps.clock.now();
      await deps.store.recordServe({
        serveId: deps.ids.next("s"),
        uid,
        creativeId: creative.creativeId,
        campaignId: creative.campaignId,
        servedAt: at,
        expiresAt: at + effective.serveTtlMs,
        maxBidCpmMicros: 0n,
        clearingCpmMicros: 0n,
        costMicros: 0n,
        test: true,
      });

      return {
        creatives: [
          {
            creativeId: creative.creativeId,
            advertiser: creative.advertiser,
            headline: creative.headline,
            body: creative.body,
            clickUrl: creative.clickUrl,
            logoLight: servedLogoUrl(deps.assetOrigin, creative.creativeId, "light", creative.logoLight),
            logoDark: servedLogoUrl(deps.assetOrigin, creative.creativeId, "dark", creative.logoDark),
            ttlMs: effective.serveTtlMs,
            // So the client can show it now rather than at the next scheduled slot.
            test: true,
          },
        ],
      };
    }
  }

  /*
   * Spend and artwork per candidate, in one wave rather than two: eligibility needs
   * both the spend and the approved creatives for every candidate, and neither
   * depends on the other.
   */
  const enriched = await Promise.all(
    campaigns.map(async (campaign) => ({
      campaign,
      spentMicros: await deps.store.getSpend(campaign.campaignId),
      approved: await deps.store.creativesForCampaign(campaign.campaignId),
    })),
  );

  const candidates: Candidate[] = enriched.map(({ campaign, spentMicros }) => ({
    campaign,
    spentMicros,
  }));
  const artwork = new Map(enriched.map(({ campaign, approved }) => [campaign.campaignId, approved] as const));

  const flatCandidates = runAuction({
    candidates,
    tags: body.tags,
    count: candidates.length,
    floorCpmMicros: effective.floorCpmMicros,
    incrementCpmMicros: effective.auctionIncrementCpmMicros,
    tieSeed: deps.ids.next("serve"),
  });

  const now = deps.clock.now();

  // Equal priority for every advertiser, and rotation across all approved ads:
  // 1. Group eligible campaigns by advertiserId so an advertiser with many campaigns
  //    never crowds out an advertiser with one campaign.
  // 2. Draw an advertiser uniformly at random, then one of their eligible campaigns,
  //    then one of that campaign's approved creatives (rotating all versions, not just [0]).
  // 3. Everyone pays the same flat rate (no bidding).
  const eligible = flatCandidates.filter(
    (winner) => (artwork.get(winner.campaign.campaignId)?.length ?? 0) > 0,
  );

  if (eligible.length === 0) {
    if (!deps.store.adNetworks) return { creatives: [] };
    const hasFallback = (await deps.store.adNetworks.list().catch(() => [])).some(
      (c) => c.enabled && (c.provider === "http-json" || (c.provider === "house" && c.house !== undefined)),
    );
    if (!hasFallback) return { creatives: [] };
    const paced = await paidServeAllowed(deps.store, effective, uid, now);
    if (!paced) return { creatives: [] };
    return serveAdNetwork(deps, uid, body, effective.serveTtlMs);
  }

  // One paid card per account per minimum gap, on the server (ownPace.ts, 2026-12-06).
  const paced = await paidServeAllowed(deps.store, effective, uid, now);
  if (!paced) return { creatives: [] };

  const byAdvertiser = new Map<string, typeof eligible>();
  for (const entry of eligible) {
    const group = byAdvertiser.get(entry.campaign.advertiserId) ?? [];
    group.push(entry);
    byAdvertiser.set(entry.campaign.advertiserId, group);
  }

  // Extract independent uniform picks across advertiser -> campaign -> creative
  // from a single [0, 1) draw so both Math.random and deterministic test sweeps
  // distribute evenly at every level.
  let unit = Math.min(1 - Number.EPSILON, Math.max(0, (deps.random ?? Math.random)()));
  const pick = <T>(items: readonly T[]): T => {
    const index = Math.min(items.length - 1, Math.floor(unit * items.length));
    unit = Math.min(1 - Number.EPSILON, Math.max(0, unit * items.length - index));
    return items[index]!;
  };

  const advertiserIds = [...byAdvertiser.keys()].sort((a, b) => a.localeCompare(b));
  const chosenAdvertiserId = pick(advertiserIds);
  const advertiserCampaigns = [...(byAdvertiser.get(chosenAdvertiserId) ?? [])].sort((a, b) =>
    a.campaign.campaignId.localeCompare(b.campaign.campaignId),
  );
  const selected = advertiserCampaigns.length > 0 ? pick(advertiserCampaigns) : undefined;
  const winners = selected === undefined ? [] : [selected];

  const served = await Promise.all(
    winners.map(async (winner) => {
      const approvedList = [...(artwork.get(winner.campaign.campaignId) ?? [])].sort((a, b) =>
        a.creativeId.localeCompare(b.creativeId),
      );
      const creative = approvedList.length > 0 ? pick(approvedList) : undefined;
      if (creative === undefined) return null;

      // Awaited, not fire-and-forget: the serve record is what makes a later
      // receipt believable (spec §9), so the response must not go out without it.
      const serveId = deps.ids.next("s");
      const tracked = deps.trackClick === undefined ? Promise.resolve(null)
        : deps.trackClick({ serveId, advertiserId: winner.campaign.advertiserId, campaignId: winner.campaign.campaignId, creativeId: creative.creativeId, servedAt: now }).catch(() => null);
      await deps.store.recordServe({
        serveId,
        uid,
        creativeId: creative.creativeId,
        campaignId: winner.campaign.campaignId,
        servedAt: now,
        expiresAt: now + effective.serveTtlMs,
        maxBidCpmMicros: winner.maxBidCpmMicros,
        clearingCpmMicros: winner.clearingCpmMicros,
        costMicros: winner.costMicros,
      });

      const servedCreative: ServedCreative = {
        creativeId: creative.creativeId,
        advertiser: creative.advertiser,
        headline: creative.headline,
        body: creative.body,
        clickUrl: (await tracked) ?? creative.clickUrl,
        logoLight: servedLogoUrl(deps.assetOrigin, creative.creativeId, "light", creative.logoLight),
        logoDark: servedLogoUrl(deps.assetOrigin, creative.creativeId, "dark", creative.logoDark),
        ttlMs: effective.serveTtlMs,
      };
      return servedCreative;
    }),
  );

  const creatives = served.filter((one): one is ServedCreative => one !== null);
  return creatives.length > 0 ? { creatives } : serveAdNetwork(deps, uid, body, effective.serveTtlMs);
}
