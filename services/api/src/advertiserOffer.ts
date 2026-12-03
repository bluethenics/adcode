/**
 * The first-deposit match (2026-12-02): an advertiser's first deposit of at least
 * `minimumMicros` is matched with `bonusMicros` of ad credit, once.
 *
 * The match is granted where the deposit is: inside the payment webhook's transaction
 * (`apply_advertiser_credit_event`, migration 20261202120000, and the memory store's
 * `applyCreditEvent`). It is written as a credit order of its own, `bonus_<order id>`, with a
 * ledger entry of kind `bonus`, so `reconcile_advertiser_credits()` still balances and the
 * portal can tell bought credit from matched credit. Three rules, enforced there:
 *
 *  - Once per advertiser, and once per owner: an owner with a second advertiser account
 *    does not get a second match.
 *  - The deposit must be at least the minimum, settled while the offer is on.
 *  - A refund or a chargeback on the matched deposit takes the match back (as far as the
 *    balance still holds it), and a dispute that is won gives it back.
 *
 * Matched credit buys verified views like any other credit. It is never refunded or paid
 * out, because nothing was paid for it.
 *
 * The settings are one row an administrator edits. Without the table - this code deployed
 * before its migration - the offer reads as off, which is also what the site shows, so the
 * site never promises a match the webhook cannot grant.
 */

export interface AdvertiserOffer {
  readonly enabled: boolean;
  /** The smallest first deposit that is matched. */
  readonly minimumMicros: bigint;
  /** What the match adds, once. Never more than the minimum: a match, not a gift. */
  readonly bonusMicros: bigint;
  /** When the offer stops, in epoch ms, or null for "until switched off". */
  readonly endsAt: number | null;
  readonly updatedAt: number | null;
  readonly updatedBy: string | null;
}

export const DEFAULT_ADVERTISER_OFFER: AdvertiserOffer = {
  enabled: false,
  minimumMicros: 50_000_000n,
  bonusMicros: 50_000_000n,
  endsAt: null,
  updatedAt: null,
  updatedBy: null,
};

/** The matched credit's order id is the deposit's, with this in front. */
export const BONUS_ORDER_PREFIX = "bonus_";
export const isBonusOrder = (orderId: string): boolean => orderId.startsWith(BONUS_ORDER_PREFIX);
export const bonusOrderId = (orderId: string): string => `${BONUS_ORDER_PREFIX}${orderId}`;

export interface AdvertiserOfferStore {
  get(): Promise<AdvertiserOffer>;
  put(next: Pick<AdvertiserOffer, "enabled" | "minimumMicros" | "bonusMicros" | "endsAt">, adminUid: string, now: number): Promise<void>;
}

/** Whether a deposit settled at `now` would be matched, before the once-only check. */
export function offerLive(offer: AdvertiserOffer, now: number): boolean {
  return offer.enabled && (offer.endsAt === null || now < offer.endsAt);
}

/** What a deposit earns: the bonus, or nothing. `alreadyMatched` covers every account of the owner. */
export function matchFor(offer: AdvertiserOffer, now: number, depositMicros: bigint, alreadyMatched: boolean): bigint {
  if (alreadyMatched || !offerLive(offer, now) || depositMicros < offer.minimumMicros) return 0n;
  return offer.bonusMicros;
}

const MAX_MINIMUM_DOLLARS = 10_000;
const MAX_BONUS_DOLLARS = 1_000;
const MAX_RUN_MS = 366 * 24 * 60 * 60 * 1000;

/**
 * The settings an administrator sent: whole dollars, a bonus no larger than the minimum, and
 * an end date (if any) in the future and within a year. Null when anything is off.
 */
export function parseAdvertiserOffer(raw: unknown, now: number): Pick<AdvertiserOffer, "enabled" | "minimumMicros" | "bonusMicros" | "endsAt"> | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { enabled, minimumDollars, bonusDollars, endsAt } = raw as Record<string, unknown>;
  if (typeof enabled !== "boolean") return null;
  if (!Number.isInteger(minimumDollars) || (minimumDollars as number) < 1 || (minimumDollars as number) > MAX_MINIMUM_DOLLARS) return null;
  if (!Number.isInteger(bonusDollars) || (bonusDollars as number) < 1 || (bonusDollars as number) > MAX_BONUS_DOLLARS) return null;
  if ((bonusDollars as number) > (minimumDollars as number)) return null;
  let end: number | null = null;
  if (endsAt !== null && endsAt !== undefined) {
    if (!Number.isInteger(endsAt) || (endsAt as number) <= now || (endsAt as number) > now + MAX_RUN_MS) return null;
    end = endsAt as number;
  }
  return {
    enabled,
    minimumMicros: BigInt(minimumDollars as number) * 1_000_000n,
    bonusMicros: BigInt(bonusDollars as number) * 1_000_000n,
    endsAt: end,
  };
}

/** What anybody may read: enough to print the offer, nothing about who set it. */
export interface PublicAdvertiserOffer {
  readonly live: boolean;
  readonly minimumMicros: string;
  readonly bonusMicros: string;
  readonly endsAt: number | null;
}

export function publicOffer(offer: AdvertiserOffer, now: number): PublicAdvertiserOffer {
  const live = offerLive(offer, now);
  return {
    live,
    minimumMicros: offer.minimumMicros.toString(),
    bonusMicros: offer.bonusMicros.toString(),
    endsAt: live ? offer.endsAt : null,
  };
}

/** The settings as the admin panel edits them. */
export function adminOffer(offer: AdvertiserOffer, now: number) {
  return {
    enabled: offer.enabled,
    live: offerLive(offer, now),
    minimumDollars: Number(offer.minimumMicros / 1_000_000n),
    bonusDollars: Number(offer.bonusMicros / 1_000_000n),
    endsAt: offer.endsAt,
    updatedAt: offer.updatedAt,
    updatedBy: offer.updatedBy,
  };
}

/** The settings, or "off" when they cannot be read: a promise the webhook cannot keep is never shown. */
export async function readAdvertiserOffer(store: AdvertiserOfferStore | undefined): Promise<AdvertiserOffer> {
  if (store === undefined) return DEFAULT_ADVERTISER_OFFER;
  try { return await store.get(); } catch { return DEFAULT_ADVERTISER_OFFER; }
}

export function createMemoryAdvertiserOfferStore(initial: AdvertiserOffer = DEFAULT_ADVERTISER_OFFER): AdvertiserOfferStore {
  let current = initial;
  return {
    async get() { return current; },
    async put(next, adminUid, now) { current = { ...next, updatedAt: now, updatedBy: adminUid }; },
  };
}
