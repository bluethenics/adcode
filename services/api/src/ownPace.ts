/**
 * The pace of ADCode's own ad cards, kept on the server (2026-12-06).
 *
 * The serving config has always carried a minimum gap between cards and a daily cap
 * (`caps.minIntervalMs`, `caps.dailyCap`), but only the editor obeyed them: the server sent a
 * paid card to whoever asked, as often as the per-minute request ceiling allowed. On 5 December
 * one account took about 6,300 paid serves in eight hours, one every four or five seconds, and
 * reported a click on nearly every one, so one advertiser paid for some 12,900 views and clicks
 * that no person could have given. A receipt still needs a serve this server issued
 * (plausibility.ts), and one serve still settles once per outcome; what was missing was any limit
 * on how many serves one account gets, and on how many clicks it can report.
 *
 * Three limits, each per account and never per device (an account's devices share them):
 *  - one paid serve per `minIntervalMs` (default a minute; the editor's fastest preset is one
 *    every five);
 *  - `dailyCap` paid views a UTC day (default 100; the fastest preset shows 60);
 *  - OWN_CLICKS_PER_DAY paid clicks a UTC day. A person clicks a few cards a week.
 *
 * Past a limit the serve answers no card, and a receipt is recorded worth nothing to anybody:
 * the person is not credited and the advertiser is not charged, so the receipt cannot be paid
 * later either. An account in the earnings review (earningReview.ts) is treated the same way for
 * every receipt, as partner cards already are.
 *
 * Fails open on a counter error, like the rate limiter: the serve record is still the defence
 * that matters, and an outage must not stop honest people earning.
 */
import type { ServingConfig, Store } from "./store.ts";

export const DEFAULT_MIN_INTERVAL_MS = 60_000;
export const DEFAULT_DAILY_CAP = 100;
export const OWN_CLICKS_PER_DAY = 20;

const DAY_MS = 86_400_000;

type Counter = Pick<Store, "bumpRequestCount">;

const minInterval = (config: ServingConfig): number => {
  const value = config.caps?.minIntervalMs;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : DEFAULT_MIN_INTERVAL_MS;
};
const dailyCap = (config: ServingConfig): number => {
  const value = config.caps?.dailyCap;
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : DEFAULT_DAILY_CAP;
};

/** Whether this account may have a paid serve now. Counts the serve when it may. */
export async function paidServeAllowed(store: Counter, config: ServingConfig, uid: string, now: number): Promise<boolean> {
  try {
    const gap = minInterval(config);
    return (await store.bumpRequestCount(`own-serve:${uid}`, Math.floor(now / gap) * gap)) <= 1;
  } catch {
    return true;
  }
}

export type PaceRefusal = "daily-cap" | "click-cap";

/** Whether a verified receipt may pay, or why not. Counts it when it may. */
export async function paidReceiptAllowed(store: Counter, config: ServingConfig, uid: string, outcome: "impression" | "click", now: number): Promise<PaceRefusal | null> {
  try {
    const dayStart = Math.floor(now / DAY_MS) * DAY_MS;
    if (outcome === "click") return (await store.bumpRequestCount(`own-click-day:${uid}`, dayStart)) > OWN_CLICKS_PER_DAY ? "click-cap" : null;
    return (await store.bumpRequestCount(`own-view-day:${uid}`, dayStart)) > dailyCap(config) ? "daily-cap" : null;
  } catch {
    return null;
  }
}
