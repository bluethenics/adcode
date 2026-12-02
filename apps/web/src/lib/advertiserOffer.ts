/**
 * The first-deposit match, as the site reads it from `/v1/advertiser-offer`
 * (services/api advertiserOffer.ts). The payment webhook grants the match, and this endpoint
 * reads the same setting, so the site states the offer exactly while a deposit would get it,
 * and says nothing at all when it is off or cannot be read.
 */
import { ECONOMICS } from "./site";

export interface AdvertiserOfferView {
  live: boolean;
  minimumMicros: string;
  bonusMicros: string;
  endsAt: number | null;
}

export function parseAdvertiserOffer(raw: unknown): AdvertiserOfferView | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { live, minimumMicros, bonusMicros, endsAt } = raw as Record<string, unknown>;
  if (typeof live !== "boolean" || typeof minimumMicros !== "string" || typeof bonusMicros !== "string") return null;
  if (!/^\d{1,15}$/.test(minimumMicros) || !/^\d{1,15}$/.test(bonusMicros)) return null;
  if (endsAt !== null && typeof endsAt !== "number") return null;
  return { live, minimumMicros, bonusMicros, endsAt: endsAt as number | null };
}

/** The offer when it is on, else null: every caller shows nothing for null. */
export function liveOffer(view: AdvertiserOfferView | null): AdvertiserOfferView | null {
  if (view === null || !view.live || BigInt(view.bonusMicros) <= 0n) return null;
  if (view.endsAt !== null && view.endsAt <= Date.now()) return null;
  return view;
}

/** Whole dollars, with cents only when there are any: "$50", "$12.50". */
export function offerDollars(micros: string): string {
  const cents = Number(BigInt(micros) / 10_000n);
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString("en-US")}` : `$${(cents / 100).toFixed(2)}`;
}

/** The verified views the bonus buys at the floor bid. */
export function bonusViews(view: AdvertiserOfferView): number {
  return Number((BigInt(view.bonusMicros) / ECONOMICS.floorBlockMicros) * ECONOMICS.impressionsPerBlock);
}

/** "until 31 December", in the visitor's words, when the offer has an end. */
export function offerEnds(view: AdvertiserOfferView): string | null {
  if (view.endsAt === null) return null;
  return `until ${new Date(view.endsAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" })}`;
}

/** The terms, one sentence, wherever the offer is stated in full. */
export function offerTerms(view: AdvertiserOfferView): string {
  return `Once per advertiser, on a first deposit of ${offerDollars(view.minimumMicros)} or more. Bonus credit buys verified views like the rest, is never refunded or paid out, and is taken back if the deposit is refunded.`;
}

/** Server-side first paint. The pages that print the offer revalidate every minute. */
export async function readAdvertiserOffer(): Promise<AdvertiserOfferView | null> {
  try {
    const { readApi } = await import("./apiRead");
    const response = await readApi("/v1/advertiser-offer", 60);
    return response.ok ? liveOffer(parseAdvertiserOffer(await response.json())) : null;
  } catch {
    return null;
  }
}

/** The browser's read, shared by every component on the page. */
let pending: Promise<AdvertiserOfferView | null> | null = null;
export function fetchAdvertiserOffer(): Promise<AdvertiserOfferView | null> {
  if (process.env["NODE_ENV"] === "development") {
    pending ??= import("./portalPreview").then(({ previewAdvertiserOffer }) => {
      const preview = previewAdvertiserOffer();
      return preview === null ? fetchLive() : preview;
    });
  }
  pending ??= fetchLive();
  return pending;
}

function fetchLive(): Promise<AdvertiserOfferView | null> {
  return fetch("/v1/advertiser-offer", { cache: "no-store" })
    .then(async (response) => (response.ok ? liveOffer(parseAdvertiserOffer(await response.json())) : null))
    .catch(() => null);
}
