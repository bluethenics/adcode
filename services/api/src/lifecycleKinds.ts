/**
 * The lifecycle email catalogue (lifecycleEmails.ts), with no imports: the kinds, their
 * categories, the job shape and where each email's button goes. Safe in a browser bundle,
 * so the admin can preview every email without pulling in the sending code.
 */

/** Mirrors mailing.ts SendResult, restated so this file imports nothing. */
export type LifecycleSendResult = { providerId: string } | { retry: boolean; code: string };

export type LifecycleCategory = "account" | "updates";
export type LifecycleAudience = "advertiser" | "member";

export interface LifecycleKindInfo {
  category: LifecycleCategory;
  audience: LifecycleAudience;
  /** Short name for the admin list. */
  label: string;
  /** When it goes out, in one line, for the admin list. */
  when: string;
  /** Whether a fresh install sends it. */
  enabledByDefault: boolean;
}

/**
 * The catalogue. The migration seeds `lifecycle_email_kinds` with exactly these keys and
 * categories (`lifecycleEmails.test.ts` reads the SQL to hold them in step).
 */
export const LIFECYCLE_KINDS = {
  "adv-start-1d": { category: "updates", audience: "advertiser", label: "Day 1 call-back", when: "A day after an advertiser account opens with no campaign and no payment", enabledByDefault: true },
  "adv-start-4d": { category: "updates", audience: "advertiser", label: "Day 4 call-back", when: "Day 4, still no campaign and no payment", enabledByDefault: true },
  "adv-start-10d": { category: "updates", audience: "advertiser", label: "Day 10 last call", when: "Day 10, still nothing: the last call-back", enabledByDefault: true },
  "adv-checkout-left": { category: "updates", audience: "advertiser", label: "Top-up not finished", when: "An hour after a credit checkout was opened and not paid", enabledByDefault: true },
  "adv-fund-campaign": { category: "updates", audience: "advertiser", label: "Campaign needs credit", when: "Six hours after a campaign was built with no credit behind it", enabledByDefault: true },
  "adv-fund-campaign-3d": { category: "updates", audience: "advertiser", label: "Campaign still unfunded", when: "Three days on, the campaign still has no credit", enabledByDefault: true },
  "adv-weekly-report": { category: "updates", audience: "advertiser", label: "Weekly results", when: "Mondays, for advertisers whose cards ran in the last seven days", enabledByDefault: true },
  "adv-comeback": { category: "updates", audience: "advertiser", label: "Come back", when: "Two weeks after a campaign spent its budget, with nothing running since", enabledByDefault: true },
  "adv-payment-failed": { category: "account", audience: "advertiser", label: "Payment failed", when: "A credit payment failed and no later one succeeded", enabledByDefault: true },
  "adv-payment-review": { category: "account", audience: "advertiser", label: "Payment in review", when: "A credit payment needs a manual check before it is added", enabledByDefault: true },
  "adv-payment-reversed": { category: "account", audience: "advertiser", label: "Payment refunded", when: "A credit payment was refunded in full or in part", enabledByDefault: true },
  "adv-payment-disputed": { category: "account", audience: "advertiser", label: "Payment disputed", when: "The card holder's bank opened a dispute on a credit payment", enabledByDefault: true },
  "adv-match-granted": { category: "account", audience: "advertiser", label: "Match added", when: "The first-deposit match lands on the account", enabledByDefault: true },
  "adv-card-in-review": { category: "account", audience: "advertiser", label: "Card in review", when: "A submitted card is still waiting for review after ten minutes", enabledByDefault: true },
  "adv-card-rejected": { category: "account", audience: "advertiser", label: "Card needs a change", when: "A card did not pass review", enabledByDefault: true },
  "adv-campaign-live": { category: "account", audience: "advertiser", label: "Campaign live", when: "A funded campaign's first card is approved", enabledByDefault: true },
  "adv-first-views": { category: "account", audience: "advertiser", label: "First views", when: "The first paid views on an advertiser's first campaign", enabledByDefault: true },
  "adv-budget-low": { category: "account", audience: "advertiser", label: "Budget at 80%", when: "A campaign has spent 80% of its budget", enabledByDefault: true },
  "adv-budget-spent": { category: "account", audience: "advertiser", label: "Budget spent", when: "A campaign has spent its budget, with its results", enabledByDefault: true },
  "adv-suspended": { category: "account", audience: "advertiser", label: "Account paused", when: "An advertiser account is suspended. Off by default: it can tip off abuse", enabledByDefault: false },
  "plan-payment-failed": { category: "account", audience: "member", label: "Plan renewal failed", when: "A plan renewal could not be charged", enabledByDefault: true },
  "plan-ending": { category: "account", audience: "member", label: "Plan ending", when: "A plan was cancelled and runs to the end of its period", enabledByDefault: true },
  "plan-ended": { category: "account", audience: "member", label: "Plan ended", when: "A plan has ended", enabledByDefault: true },
  "plan-checkout-left": { category: "updates", audience: "member", label: "Upgrade not finished", when: "An hour after a plan checkout was opened and not paid", enabledByDefault: true },
} as const satisfies Record<string, LifecycleKindInfo>;

export type LifecycleKind = keyof typeof LIFECYCLE_KINDS;
export const LIFECYCLE_KIND_KEYS = Object.keys(LIFECYCLE_KINDS) as LifecycleKind[];

export function isLifecycleKind(value: unknown): value is LifecycleKind {
  return typeof value === "string" && Object.hasOwn(LIFECYCLE_KINDS, value);
}

/** The first-deposit match as it stands when the email is claimed, never a promise from the past. */
export interface LifecycleOffer { live: boolean; minimumMicros: number; bonusMicros: number; endsAt: number | null }

export interface LifecycleJob {
  id: string;
  leaseToken: string;
  kind: LifecycleKind;
  email: string;
  /** The advertiser's brand, or the person's display name; may be empty. */
  name: string;
  /** What the rule saw: amounts, campaign names, results. Shaped per kind (`LifecycleData`). */
  data: Record<string, unknown>;
  /** Only for `updates` mail. */
  unsubscribeToken: string | null;
  offer: LifecycleOffer | null;
}

export interface LifecycleStore {
  prepare(now: number): Promise<void>;
  claim(now: number, limit: number): Promise<LifecycleJob[]>;
  eligible(id: string, leaseToken: string, now: number): Promise<boolean>;
  finish(id: string, leaseToken: string, result: LifecycleSendResult, now: number): Promise<void>;
}

/** Admin view and switches (Admin > Money > Emails). */
export interface LifecycleKindStats { kind: LifecycleKind; enabled: boolean; pending: number; sent30d: number; delivered30d: number; failed30d: number; lastSentAt: number | null }
export interface LifecycleAdminStore {
  list(now: number): Promise<LifecycleKindStats[]>;
  setEnabled(kind: LifecycleKind, enabled: boolean, by: string, now: number): Promise<void>;
  unsubscribe(token: string, now: number): Promise<void>;
  /** Advertisers from before these emails who never launched: counted, or queued for one call-back. */
  backfill(now: number, send: boolean): Promise<number>;
}

const UTM = (kind: LifecycleKind) => ({ utm_source: "adcode", utm_medium: "email", utm_campaign: "lifecycle", utm_content: kind });

/** Where each email's main button goes. */
export function lifecycleActionUrl(origin: URL, kind: LifecycleKind, data: Record<string, unknown> = {}): string {
  const campaignId = typeof data["campaignId"] === "string" ? data["campaignId"] : null;
  const path: string = (() => {
    switch (kind) {
      case "adv-start-1d": case "adv-start-4d": case "adv-start-10d": case "adv-comeback":
        return "/portal/campaigns/new";
      case "adv-checkout-left": case "adv-fund-campaign": case "adv-fund-campaign-3d":
      case "adv-payment-failed": case "adv-payment-review": case "adv-payment-reversed": case "adv-payment-disputed":
      case "adv-match-granted": case "adv-budget-low":
        return "/portal/billing";
      case "adv-card-rejected": case "adv-card-in-review": case "adv-campaign-live": case "adv-first-views": case "adv-budget-spent":
        return campaignId === null ? "/portal" : `/portal/campaigns/${encodeURIComponent(campaignId)}`;
      case "adv-weekly-report": case "adv-suspended":
        return "/portal";
      case "plan-payment-failed": case "plan-ending": case "plan-ended": case "plan-checkout-left":
        return "/ai-tokens";
    }
  })();
  const url = new URL(path, origin);
  url.search = new URLSearchParams(UTM(kind)).toString();
  return url.href;
}

export function lifecycleUnsubscribeUrl(origin: URL, token: string): string {
  return origin.origin + "/v1/email/unsubscribe?token=" + encodeURIComponent(token) + "&topic=advertiser";
}

export interface LifecycleRenderInput {
  job: LifecycleJob;
  actionUrl: string;
  unsubscribeUrl: string | null;
  postalAddress: string;
  siteOrigin: string;
}
