/**
 * What advertisers do and decide, for Admin > Advertisers > Behaviour (2026-12-06).
 *
 * Most of it is already in the tables an advertiser's actions write: the account, its campaigns
 * (rate, budget, targets, status), its cards, its credit orders and what each campaign spent. So
 * the funnel is read from those, and it covers every advertiser there has ever been, not only
 * those who arrived after this was written.
 *
 * What no table kept is what changed afterwards: a campaign paused, set live again or ended,
 * budget moved between campaigns, and why a campaign was stopped. Those go in
 * `advertiser_events` (migration 20261206150000), one row per change, with the advertiser's id,
 * never an email, a name or a domain. Recording one never fails the action it records.
 */

/** Why an advertiser stopped a campaign: one tap on Pause or End, or none. */
export const STOP_REASONS = ["results", "budget", "testing", "creative", "season", "other"] as const;
export type StopReason = (typeof STOP_REASONS)[number];
export const STOP_REASON_LABEL: Record<StopReason, string> = {
  results: "Not enough results",
  budget: "Saving budget",
  testing: "Was a test",
  creative: "Changing the card",
  season: "Done for now",
  other: "Something else",
};
export const isStopReason = (value: unknown): value is StopReason => typeof value === "string" && (STOP_REASONS as readonly string[]).includes(value);

export const ADVERTISER_EVENT_KINDS = ["campaign-paused", "campaign-resumed", "campaign-ended", "budget-moved"] as const;
export type AdvertiserEventKind = (typeof ADVERTISER_EVENT_KINDS)[number];

export interface AdvertiserEvent {
  advertiserId: string;
  campaignId: string;
  kind: AdvertiserEventKind;
  reason: StopReason | null;
  amountMicros: bigint | null;
  at: number;
}

/** The rows the summary is built from: advertisers who opened in the window, and what they did. */
export interface BehaviourRows {
  advertisers: { advertiserId: string; createdAt: number; suspended: boolean }[];
  campaigns: { advertiserId: string; createdAt: number; status: "active" | "paused" | "ended"; cpmMicros: bigint; budgetMicros: bigint; tags: number; spentMicros: bigint }[];
  creatives: { advertiserId: string; status: "approved" | "pending" | "rejected" }[];
  /** Credit orders, the first-deposit match's bonus orders left out. */
  orders: { advertiserId: string; createdAt: number; status: string; amountMicros: bigint }[];
  /** Changes in the window, by any advertiser. */
  events: AdvertiserEvent[];
}

export interface AdvertiserBehaviourStore {
  record(event: AdvertiserEvent): Promise<void>;
  rows(since: number): Promise<BehaviourRows>;
}

export const FUNNEL_STEPS = ["opened", "campaign", "card", "checkout", "paid", "approved", "spent", "paid-again"] as const;
export type FunnelStep = (typeof FUNNEL_STEPS)[number];
export const FUNNEL_LABEL: Record<FunnelStep, string> = {
  opened: "Opened an account",
  campaign: "Built a campaign",
  card: "Submitted a card",
  checkout: "Opened a checkout",
  paid: "Paid",
  approved: "Had a card approved",
  spent: "Spent on views",
  "paid-again": "Paid a second time",
};

const PAID = new Set(["paid", "partially_reversed"]);
const HOUR_MS = 3_600_000;

export interface BehaviourSummary {
  days: number;
  countedAt: number;
  funnel: { step: FunnelStep; label: string; advertisers: number; medianHours: number | null }[];
  /** The step that lost the largest share of those who reached the one before it. */
  dropOff: { step: FunnelStep; label: string; lost: number; share: number } | null;
  checkouts: { opened: number; paid: number; abandonedMicros: string; paidMicros: string };
  decisions: { campaigns: number; medianCpmMicros: string | null; medianBudgetMicros: string | null; medianTags: number | null; untargeted: number };
  changes: Record<AdvertiserEventKind, number>;
  stopReasons: { reason: StopReason; label: string; count: number }[];
  /** Pauses and ends with no reason given. */
  stopsWithoutReason: number;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}
function medianBig(values: bigint[]): bigint | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sorted[sorted.length >> 1]!;
}

export function summarizeAdvertiserBehaviour(rows: BehaviourRows, now: number, days: number): BehaviourSummary {
  const since = now - days * 86_400_000;
  const cohort = rows.advertisers.filter((advertiser) => advertiser.createdAt >= since && advertiser.createdAt <= now);
  const opened = new Map(cohort.map((advertiser) => [advertiser.advertiserId, advertiser.createdAt]));
  const mine = <T extends { advertiserId: string }>(list: T[]) => list.filter((row) => opened.has(row.advertiserId));
  const campaigns = mine(rows.campaigns);
  const creatives = mine(rows.creatives);
  const orders = mine(rows.orders);

  // When each advertiser first reached a step; null where the tables keep no time (cards).
  const reached = new Map<FunnelStep, Map<string, number | null>>(FUNNEL_STEPS.map((step) => [step, new Map()]));
  const reach = (step: FunnelStep, advertiserId: string, at: number | null) => {
    const seen = reached.get(step)!;
    const before = seen.get(advertiserId);
    if (before === undefined || (at !== null && (before === null || at < before))) seen.set(advertiserId, at);
  };
  for (const [advertiserId, at] of opened) reach("opened", advertiserId, at);
  for (const campaign of campaigns) {
    reach("campaign", campaign.advertiserId, campaign.createdAt);
    if (campaign.spentMicros > 0n) reach("spent", campaign.advertiserId, null);
  }
  for (const creative of creatives) {
    reach("card", creative.advertiserId, null);
    if (creative.status === "approved") reach("approved", creative.advertiserId, null);
  }
  const paidTimes = new Map<string, number[]>();
  for (const order of orders) {
    reach("checkout", order.advertiserId, order.createdAt);
    if (PAID.has(order.status)) {
      reach("paid", order.advertiserId, order.createdAt);
      paidTimes.set(order.advertiserId, [...(paidTimes.get(order.advertiserId) ?? []), order.createdAt]);
    }
  }
  for (const [advertiserId, times] of paidTimes) if (times.length >= 2) reach("paid-again", advertiserId, [...times].sort((a, b) => a - b)[1]!);

  const funnel = FUNNEL_STEPS.map((step) => {
    const seen = reached.get(step)!;
    const hours = [...seen].flatMap(([advertiserId, at]) => (at === null || step === "opened" ? [] : [Math.max(0, (at - opened.get(advertiserId)!) / HOUR_MS)]));
    const value = median(hours);
    return { step, label: FUNNEL_LABEL[step], advertisers: seen.size, medianHours: value === null ? null : Math.round(value * 10) / 10 };
  });

  let dropOff: BehaviourSummary["dropOff"] = null;
  for (let index = 1; index < funnel.length; index++) {
    const before = funnel[index - 1]!.advertisers;
    const after = funnel[index]!.advertisers;
    if (before === 0 || after >= before) continue;
    const share = (before - after) / before;
    if (dropOff === null || share > dropOff.share) dropOff = { step: funnel[index]!.step, label: funnel[index]!.label, lost: before - after, share: Math.round(share * 1000) / 1000 };
  }

  const abandoned = orders.filter((order) => !PAID.has(order.status) && order.status !== "review_required");
  const paid = orders.filter((order) => PAID.has(order.status));
  const sum = (list: { amountMicros: bigint }[]) => list.reduce((total, order) => total + order.amountMicros, 0n);

  const events = rows.events.filter((event) => event.at >= since && event.at <= now);
  const changes = Object.fromEntries(ADVERTISER_EVENT_KINDS.map((kind) => [kind, events.filter((event) => event.kind === kind).length])) as Record<AdvertiserEventKind, number>;
  const stops = events.filter((event) => event.kind === "campaign-paused" || event.kind === "campaign-ended");
  const stopReasons = STOP_REASONS.map((reason) => ({ reason, label: STOP_REASON_LABEL[reason], count: stops.filter((event) => event.reason === reason).length }))
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count);

  const cpm = medianBig(campaigns.map((campaign) => campaign.cpmMicros));
  const budget = medianBig(campaigns.map((campaign) => campaign.budgetMicros));
  return {
    days,
    countedAt: now,
    funnel,
    dropOff,
    checkouts: { opened: orders.length, paid: paid.length, abandonedMicros: sum(abandoned).toString(), paidMicros: sum(paid).toString() },
    decisions: {
      campaigns: campaigns.length,
      medianCpmMicros: cpm === null ? null : cpm.toString(),
      medianBudgetMicros: budget === null ? null : budget.toString(),
      medianTags: median(campaigns.map((campaign) => campaign.tags)),
      untargeted: campaigns.filter((campaign) => campaign.tags === 0).length,
    },
    changes,
    stopReasons,
    stopsWithoutReason: stops.filter((event) => event.reason === null).length,
  };
}

/** Records a change; a failure is logged by nobody and never fails the action. */
export async function noteAdvertiserEvent(store: AdvertiserBehaviourStore | undefined, event: AdvertiserEvent): Promise<void> {
  try {
    await store?.record(event);
  } catch {
    // The change itself has happened; losing its row only thins the Behaviour figures.
  }
}

/** In memory, for tests and local runs: events here, the rest from the memory store's maps. */
export function createMemoryAdvertiserBehaviourStore(read: () => Omit<BehaviourRows, "events">): AdvertiserBehaviourStore & { events: AdvertiserEvent[] } {
  const events: AdvertiserEvent[] = [];
  return {
    events,
    async record(event) { events.push(event); },
    async rows(since) {
      const base = read();
      return { ...base, advertisers: base.advertisers.filter((row) => row.createdAt >= since), events: events.filter((event) => event.at >= since) };
    },
  };
}
