/**
 * The advertiser pages' server-side reads: the live network figures and the first-deposit
 * match, for the first paint. Kept apart from `advertisers.ts` and `advertiserOffer.ts`
 * because client components import those, and `readApi` brings the in-process API (and
 * everything it imports) along with it: a server page may pay for that, a browser bundle
 * must not.
 */
import { readApi } from "./apiRead";
import { publishable } from "./advertisers";
import { liveOffer, parseAdvertiserOffer, type AdvertiserOfferView } from "./advertiserOffer";
import { parsePublicStats, type PublicStats } from "./publicStats";

/** The live figures, or null when unavailable or under the traction gate; the client refreshes them every minute. */
export async function readNetworkStats(): Promise<PublicStats | null> {
  try {
    const response = await readApi("/v1/stats", 60);
    return response.ok ? publishable(parsePublicStats(await response.json())) : null;
  } catch {
    return null;
  }
}

/** The match while it is live, else null. The pages that print it revalidate every minute. */
export async function readAdvertiserOffer(): Promise<AdvertiserOfferView | null> {
  try {
    const response = await readApi("/v1/advertiser-offer", 60);
    return response.ok ? liveOffer(parseAdvertiserOffer(await response.json())) : null;
  } catch {
    return null;
  }
}
