/**
 * Taking money from an advertiser.
 *
 * A port, for the same reason the store is one: the whole funding path can be built and
 * tested with no payment account in existence, and the adapter that actually talks to
 * Dodo stays a thin translation layer.
 *
 * Note what is NOT here. Nothing in this interface returns a balance or moves money in
 * our own records - a checkout only produces a link for the advertiser to pay at. The
 * balance moves when the signed webhook arrives, and nowhere else. Crediting on a
 * "checkout created" response would credit people who never paid.
 */
import { isCountryCode } from "./regions.ts";

export interface CheckoutRequest {
  orderId: string;
  advertiserId: string;
  advertiserName: string;
  /** Dodo requires a customer; the signed-in advertiser's address is used. */
  advertiserEmail: string;
  /** ISO 3166-1 alpha-2. Dodo requires a billing country for tax. */
  billingCountry: string;
  amountMicros: bigint;
  /** Where Dodo returns the browser once payment finishes. */
  returnUrl: string;
  cancelUrl: string;
  /** Which Dodo product the payment is for; missing is an advertiser deposit. */
  product?: "advertiser" | "ai-tokens" | "ai-wallet" | "plan-weekly" | "plan-monthly" | "plan-pro" | "plan-max" | "plan-unlimited" | YearlyPlanProduct;
  /** Server-authored subscription identity; never copied from an untrusted request. */
  metadata?: Record<string, string>;
}

/** A plan paid once a year: its own Dodo product, priced at the plan's yearlyCents. */
export type YearlyPlanProduct = "plan-monthly-year" | "plan-pro-year" | "plan-max-year";

/**
 * Codes people type that are not ISO 3166-1 alpha-2, mapped to the one they mean.
 *
 * "UK" is the common one: it is the United Kingdom's everyday abbreviation, but its ISO code is
 * GB. On 5 December 2026 a new advertiser's first four checkouts failed in under a second because
 * the provider refused "UK"; they were told "the payment provider didn't respond" each time and
 * finally paid as "US". EL is the EU's own code for Greece, which ISO spells GR.
 */
const COUNTRY_ALIASES: Readonly<Record<string, string>> = { UK: "GB", EL: "GR" };

/**
 * A billing country as the provider accepts it: a real ISO 3166-1 alpha-2 code.
 *
 * Case and surrounding space are forgiven, and a known alias is mapped ("UK" to "GB"). Any other
 * two letters that are not a country are refused here, where the caller can be told which field
 * is wrong, rather than sent on to the provider, which refuses them with no reason we can show.
 */
export function parseCountry(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const typed = raw.trim().toUpperCase();
  const code = COUNTRY_ALIASES[typed] ?? typed;
  return isCountryCode(code) ? code : null;
}

export interface CheckoutSession {
  sessionId: string;
  /** The hosted page to send the advertiser to. */
  checkoutUrl: string;
}

export interface PaymentProvider {
  /** Read the authoritative paid period when a lifecycle webhook was missed. */
  getSubscription?(subscriptionId: string): Promise<unknown | null>;
  /** Whether a product is configured at all (its id is set), without asking the provider. */
  hasProduct?(product: NonNullable<CheckoutRequest["product"]>): boolean;
  /** Preflight known missing credentials/products before reserving a subscription checkout. */
  canCreateCheckout?(product: NonNullable<CheckoutRequest["product"]>): boolean | Promise<boolean>;
  /** Null on any provider failure; the caller turns that into a 502 rather than a 500. */
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession | null>;
  /** Stop a subscription renewing; it stays active to the end of the period already paid. True when the provider accepted it. */
  cancelAtPeriodEnd?(subscriptionId: string): Promise<boolean>;
  /** A short-lived hosted portal session for this account's provider customer. */
  customerPortal?(customerId: string, returnUrl: string): Promise<string | null>;
}

/** Smallest currency unit, which is what Dodo takes and returns. Micros are a millionth. */
export function microsToMinorUnits(micros: bigint): number {
  return Number(micros / 10_000n);
}

/** Funding bounds, so a typo cannot create a $4m payment link. */
export const FUNDING_LIMITS = {
  minMicros: 1_000_000n, // $1 — one 500-impression block at the auction floor
  maxMicros: 10_000_000_000n, // $10,000
} as const;

export function parseFundingAmount(raw: unknown): bigint | null {
  if (typeof raw !== "string" || !/^[0-9]{1,19}$/.test(raw)) return null;
  const value = BigInt(raw);
  if (value < FUNDING_LIMITS.minMicros || value > FUNDING_LIMITS.maxMicros) return null;
  // Dodo bills in whole minor units, so anything finer than a cent cannot be charged and
  // would silently round - better to refuse it than to take a different amount than asked.
  if (value % 10_000n !== 0n) return null;
  return value;
}
