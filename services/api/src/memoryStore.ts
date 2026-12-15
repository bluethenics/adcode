/**
 * The in-memory `Store`.
 *
 * Backs every unit and conformance test. It is not a stub: it enforces the same
 * invariants Firestore will - idempotent receipt creation, refusal of a duplicate entry
 * id, and a balance cache written in the same step as the append. A test double that is
 * more permissive than production tests nothing worth testing.
 */
import { createAdNetworkMemoryStore } from "./adNetworkMemoryStore.ts";
import { planBudgetMove } from "./campaignBudget.ts";
import { createTagflowMemoryStore } from "./tagflowMemoryStore.ts";
import type { EarningsConversionRecord } from "./earningsConversion.ts";
import { utcDay } from "./day.ts";
import { campaignMatches } from "./regions.ts";
import { countDevelopers, sightings, summarizeGrowth, type MilestoneRow, type PresenceRow } from "./growth.ts";
import { applyEntry, EMPTY_BALANCE, type Balance, type LedgerEntry } from "./ledger.ts";
import {
  BAD_ORDER_STATUSES,
  entriesForShares,
  planReferralShares,
  sourceFactsFrom,
  summarizeReferrer,
} from "./referrals.ts";
import {
  DEFAULT_REFERRAL_CONFIG,
  type AttributionRecord,
  type RefCodeRecord,
  type ReferralConfig,
  type ReferralShareRecord,
} from "./store.ts";
import type { ModelCatalogRecord } from "./modelCatalog.ts";
import type { ModelOutcomeRow } from "./modelOutcomes.ts";
import type { StatusIncidentRecord, StatusIncidentUpdateRecord } from "./status.ts";
import { createMemoryNetworkImpressionStore } from "./networkImpressions.ts";
import { createMemoryNetworkClickStore } from "./networkClicks.ts";
import { createMemoryEarningReviewStore } from "./earningReview.ts";
import { createMemoryAdSafetyStore, createMemoryEarningHoldStore } from "./adSafety.ts";
import { createMemoryAbuseStore } from "./abuse.ts";
import { createMemoryAdPlaceViewStore } from "./adPlaces.ts";
import { createMemoryAdvertiserApiStore } from "./advertiserApiStore.ts";
import { createMemoryCardProofStore, createMemoryTrafficSignalStore } from "./adTraffic.ts";
import { createMemoryAdvertiserBehaviourStore } from "./advertiserBehaviour.ts";
import { bonusOrderId, createMemoryAdvertiserOfferStore, isBonusOrder, matchFor } from "./advertiserOffer.ts";
import type {
  ActivityDay,
  AdminRecord,
  AdvertiserRecord,
  AuditRecord,
  CampaignStats,
  CampaignRecord,
  AssetRecord,
  CreativeRecord,
  EntryPage,
  Page,
  ReceiptRecord,
  NoticeRecord,
  PayoutProfileRecord,
  PayoutCorridorRecord,
  PostRecord,
  ReleaseRecord,
  ReportPage,
  ReportRecord,
  WithdrawalPage,
  WithdrawalRecord,
  SeriesPoint,
  UserPage,
  ServeRecord,
  ServingConfig,
  Store,
  CreditOrderRecord,
  UserRecord,
} from "./store.ts";

export const DEFAULT_CONFIG: ServingConfig = {
  killSwitch: false,
  /*
   * A ceiling, not the binding constraint.
   *
   * Remote config may only ever *tighten* what the client shipped (§1), so a server cap
   * below a client preset silently overrules it - `dailyCap: 12` here made "Max · 60/day"
   * mean twelve. These sit above every preset so the user's own choice is what decides,
   * and the server keeps the power to clamp down in an emergency.
   */
  caps: { minIntervalMs: 60_000, dailyCap: 100 },
  defaultCpmMicros: 8_000_000n,
  // Customer-facing unit: $1 per 500 impressions. CPM remains the storage and
  // settlement unit, so the equivalent floor is $2 CPM.
  floorCpmMicros: 2_000_000n,
  auctionIncrementCpmMicros: 20_000n,
  revSharePercent: 50n,
  spendShardCount: 4,
  serveTtlMs: 600_000,
  rateWindowMs: 60_000,
  // Generous: an honest client at the `max` cadence sends a handful of requests a minute,
  // so this only bites on something automated.
  requestsPerWindow: 120,
};

export function createMemoryStore(): Store & { reset(): void } {
  const tagflow = createTagflowMemoryStore();
  let users = new Map<string, UserRecord>();
  let advertisers = new Map<string, AdvertiserRecord>();
  let campaigns = new Map<string, CampaignRecord>();
  let creatives = new Map<string, CreativeRecord>();
  let assets = new Map<string, AssetRecord>();
  let serves = new Map<string, ServeRecord>();
  let receipts = new Map<string, ReceiptRecord>();
  // Keyed "<uid> <day>", the same grain as the table's composite primary key.
  let activity = new Map<string, ActivityDay>();
  // Keyed uid NUL name, like the table's composite primary key.
  let milestones = new Map<string, MilestoneRow>();
  // When each activity day's first and latest flush arrived, keyed like `activity`.
  let activitySeen = new Map<string, { firstAt: number; lastAt: number }>();
  // Keyed uid NUL day: each UTC day a milestone was reported on, like `milestone_days`.
  let milestoneDays = new Map<string, PresenceRow>();
  let entries: LedgerEntry[] = [];

  /** Activity rows with their uid. Keyed uid NUL day, as `addActivity` writes them; the uid is not stored on the row. */
  const activityRows = (): { uid: string; day: string; firstAt?: number; lastAt?: number }[] =>
    [...activity.entries()].map(([key, day]) => ({ uid: key.slice(0, key.indexOf("\u0000")), day: day.day, ...activitySeen.get(key) }));
  let balances = new Map<string, Balance>();
  let spend = new Map<string, bigint>();
  let requestCounts = new Map<string, number>();
  let reports = new Map<string, ReportRecord>();
  let payoutProfiles = new Map<string, PayoutProfileRecord>();
  let payoutCorridors = new Map<string, PayoutCorridorRecord>();
  let withdrawals = new Map<string, WithdrawalRecord>();
  /** Keyed uid NUL requestId, like the table's composite primary key. The audit trail. */
  let conversions = new Map<string, EarningsConversionRecord>();
  let creditOrders = new Map<string, CreditOrderRecord>();
  let providerWebhookIds = new Set<string>();
  let providerObjectIds = new Set<string>();
  let disputeDebits = new Map<string, bigint>();
  /** What each order still counts for, as the SQL's fold over `advertiser_credit_entries`. */
  let creditOrderNet = new Map<string, bigint>();
  /** The match a refund or dispute took back, keyed like its ledger entry: kind, then object id. */
  let bonusDebits = new Map<string, bigint>();
  let posts = new Map<string, PostRecord>();
  let releases = new Map<string, ReleaseRecord>();
  let notices = new Map<string, NoticeRecord>();
  let statusIncidents = new Map<string, StatusIncidentRecord>();
  let statusIncidentUpdates = new Map<string, StatusIncidentUpdateRecord>();
  let testServes = new Map<string, string>();
  let audit: AuditRecord[] = [];
  let admins = new Map<string, AdminRecord>();
  let config: ServingConfig = { ...DEFAULT_CONFIG };
  let modelCatalog: ModelCatalogRecord | null = null;
  let modelOutcomes = new Map<string, ModelOutcomeRow>();
  let referralConfig: ReferralConfig = { ...DEFAULT_REFERRAL_CONFIG, houseAdvertiserIds: [] };
  let refCodes = new Map<string, RefCodeRecord>();
  // Keyed kind NUL subject id, like the table's composite primary key.
  let attributions = new Map<string, AttributionRecord>();
  let referralShares: ReferralShareRecord[] = [];

  const allSightings = (): { uid: string; at: number }[] =>
    sightings({ serves: serves.values(), activity: activityRows(), milestones: milestones.values(), milestoneDays: milestoneDays.values() });
  const campaignAdvertiser = (): Map<string, string> =>
    new Map([...campaigns.values()].map((c) => [c.campaignId, c.advertiserId]));
  const attributionKey = (kind: string, subjectId: string): string => `${kind}\u0000${subjectId}`;

  const adNetworks = createAdNetworkMemoryStore(entry => {
    if (entries.some(existing => existing.entryId === entry.entryId)) throw new Error("Duplicate ledger entry");
    entries.push(entry);
    balances.set(entry.uid, applyEntry(balances.get(entry.uid) ?? EMPTY_BALANCE, entry));
  });

  const earningReviews = createMemoryEarningReviewStore(() => users.values());
  // Bans, domain blocks and sign-up flags (abuse.ts); administrators are never banned.
  const abuse = createMemoryAbuseStore(() => users.values(), (email) => admins.has(email.toLowerCase()));
  const advertiserOffer = createMemoryAdvertiserOfferStore();

  return {
    ...tagflow,
    adNetworks,
    networkImpressions: createMemoryNetworkImpressionStore(),
    networkClicks: createMemoryNetworkClickStore(),
    earningReviews,
    abuse,
    adSafety: createMemoryAdSafetyStore(),
    cardProofs: createMemoryCardProofStore(),
    trafficSignals: createMemoryTrafficSignalStore(),
    adPlaceViews: createMemoryAdPlaceViewStore(),
    advertiserApi: createMemoryAdvertiserApiStore({ campaigns: () => campaigns, receipts: () => receipts.values() }),
    advertiserBehaviour: createMemoryAdvertiserBehaviourStore(() => {
      const owner = new Map([...campaigns.values()].map((campaign) => [campaign.campaignId, campaign.advertiserId]));
      return {
        advertisers: [...advertisers.values()].map((row) => ({ advertiserId: row.advertiserId, createdAt: row.createdAt, suspended: row.status === "suspended" })),
        campaigns: [...campaigns.values()].map((row) => ({ advertiserId: row.advertiserId, createdAt: row.createdAt, status: row.status, cpmMicros: row.cpmMicros, budgetMicros: row.budgetMicros, tags: row.targetTags.length, spentMicros: spend.get(row.campaignId) ?? 0n })),
        creatives: [...creatives.values()].flatMap((row) => { const advertiserId = owner.get(row.campaignId); return advertiserId === undefined ? [] : [{ advertiserId, status: row.status }]; }),
        orders: [...creditOrders.values()].filter((row) => !isBonusOrder(row.orderId)).map((row) => ({ advertiserId: row.advertiserId, createdAt: row.createdAt, status: row.status, amountMicros: row.amountMicros })),
      };
    }),
    earningHolds: createMemoryEarningHoldStore(),
    advertiserOffer,
    reset() {
      tagflow.resetTagflow();
      adNetworks.reset();
      earningReviews.reset();
      abuse.reset();
      users = new Map();
      advertisers = new Map();
      campaigns = new Map();
      creatives = new Map();
      assets = new Map();
      serves = new Map();
      receipts = new Map();
      activity = new Map();
      activitySeen = new Map();
      milestones = new Map();
      milestoneDays = new Map();
      entries = [];
      balances = new Map();
      spend = new Map();
      requestCounts = new Map();
      reports = new Map();
      payoutProfiles = new Map();
      conversions = new Map();
      payoutCorridors = new Map();
      withdrawals = new Map();
      creditOrders = new Map();
      providerWebhookIds = new Set();
      providerObjectIds = new Set();
      disputeDebits = new Map();
      creditOrderNet = new Map();
      bonusDebits = new Map();
      posts = new Map();
      releases = new Map();
      notices = new Map();
      statusIncidents = new Map();
      statusIncidentUpdates = new Map();
      testServes = new Map();
      audit = [];
      admins = new Map();
      config = { ...DEFAULT_CONFIG };
      modelCatalog = null;
      modelOutcomes = new Map();
      referralConfig = { ...DEFAULT_REFERRAL_CONFIG, houseAdvertiserIds: [] };
      refCodes = new Map();
      attributions = new Map();
      referralShares = [];
    },

    async getUser(uid) {
      return users.get(uid) ?? null;
    },

    async putUser(user) {
      users.set(user.uid, user);
    },

    async putAdvertiser(advertiser) {
      advertisers.set(advertiser.advertiserId, advertiser);
    },

    async getAdvertiser(advertiserId) {
      return advertisers.get(advertiserId) ?? null;
    },

    async advertiserForOwner(uid) {
      for (const a of advertisers.values()) {
        if (a.ownerUids.includes(uid)) return a;
      }
      return null;
    },

    async putCampaign(campaign) {
      campaigns.set(campaign.campaignId, campaign);
    },

    async getCampaign(campaignId) {
      return campaigns.get(campaignId) ?? null;
    },

    async campaignsForAdvertiser(advertiserId) {
      return [...campaigns.values()]
        .filter((c) => c.advertiserId === advertiserId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    async liveImpressions() {
      return users.size + new Set(allSightings().map((row) => row.uid)).size
        + [...serves.values()].filter((serve) => !serve.test).length
        + [...activity.values()].reduce((total, day) => total + day.acceptedEdits + day.sessions, 0);
    },

    async publicStats(now) {
      const paid = [...receipts.values()].filter((receipt) => receipt.costMicros > 0n);
      const clicks = paid.filter((receipt) => receipt.outcome === "click").length;
      return {
        impressions: paid.length - clicks, clicks, activeCampaigns:
          [...campaigns.values()].filter((campaign) => campaign.status === "active").length,
        ...countDevelopers(now, users.values(), sightings({ serves: serves.values(), activity: activityRows(), milestones: milestones.values(), milestoneDays: milestoneDays.values() })),
      };
    },

    async growthStats(now) {
      return summarizeGrowth({
        now,
        users: users.values(),
        serves: serves.values(),
        receipts: receipts.values(),
        activity: activityRows(),
        milestones: milestones.values(),
        milestoneDays: milestoneDays.values(),
        withdrawals: withdrawals.values(),
      });
    },

    async statsForCampaign(campaignId): Promise<CampaignStats> {
      let serveCount = 0;
      for (const s of serves.values()) if (s.campaignId === campaignId) serveCount += 1;

      let impressions = 0;
      let clicks = 0;
      let spentMicros = 0n;

      for (const r of receipts.values()) {
        // A zero-cost receipt is an admin test card: recorded, billed to nobody, and not
        // a view anybody bought. Same rule as `publicStats`.
        if (r.campaignId !== campaignId || r.costMicros === 0n) continue;
        if (r.outcome === "click") clicks += 1;
        else impressions += 1;
        spentMicros += r.costMicros;
      }

      return { campaignId, serves: serveCount, impressions, clicks, spentMicros };
    },

    async transitionCampaignCommitment({ advertiserId, campaignId, next, spentMicros }) {
      const advertiser = advertisers.get(advertiserId);
      const campaign = campaigns.get(campaignId);
      if (advertiser === undefined || campaign === undefined || campaign.advertiserId !== advertiserId) {
        return { ok: false, reason: "not-found" };
      }
      if (campaign.status === "ended") return { ok: false, reason: "invalid-state" };
      if (campaign.status === next) return { ok: true, campaign };

      const remaining = campaign.budgetMicros - spentMicros;
      if (next === "active") {
        if (remaining > advertiser.fundedMicros - advertiser.reservedMicros) {
          return { ok: false, reason: "insufficient-funds" };
        }
        advertisers.set(advertiserId, {
          ...advertiser,
          reservedMicros: advertiser.reservedMicros + remaining,
        });
      } else {
        const reservedMicros = advertiser.reservedMicros - remaining;
        advertisers.set(advertiserId, {
          ...advertiser,
          reservedMicros: reservedMicros < 0n ? 0n : reservedMicros,
        });
      }
      const updated = { ...campaign, status: next };
      campaigns.set(campaignId, updated);
      return { ok: true, campaign: updated };
    },

    async moveCampaignBudget({ advertiserId, fromCampaignId, toCampaignId, amountMicros, maxBudgetMicros }) {
      // No await between the reads and the writes, so nothing can settle in between.
      const advertiser = advertisers.get(advertiserId);
      const from = campaigns.get(fromCampaignId);
      const to = campaigns.get(toCampaignId);
      if (advertiser === undefined || from === undefined || to === undefined) {
        return { ok: false, reason: "not-found" };
      }
      const plan = planBudgetMove({
        advertiser,
        from,
        to,
        fromSpentMicros: spend.get(fromCampaignId) ?? 0n,
        amountMicros,
        maxBudgetMicros,
      });
      if (!plan.ok) return plan;

      const nextAdvertiser = { ...advertiser, reservedMicros: plan.reservedMicros };
      const nextFrom = { ...from, budgetMicros: plan.fromBudgetMicros };
      const nextTo = { ...to, budgetMicros: plan.toBudgetMicros };
      advertisers.set(advertiserId, nextAdvertiser);
      campaigns.set(fromCampaignId, nextFrom);
      campaigns.set(toCampaignId, nextTo);
      return { ok: true, advertiser: nextAdvertiser, from: nextFrom, to: nextTo };
    },

    async activeCampaignsFor(tags) {
      return [...campaigns.values()].filter(
        (c) => c.status === "active" && campaignMatches(c.targetTags, tags),
      );
    },

    async putAsset(key, asset) {
      assets.set(key, asset);
    },

    async getAsset(key) {
      return assets.get(key) ?? null;
    },

    async putCreative(creative) {
      creatives.set(creative.creativeId, creative);
    },

    async getCreative(creativeId) {
      return creatives.get(creativeId) ?? null;
    },

    async creativesForCampaign(campaignId) {
      return [...creatives.values()].filter(
        (c) => c.campaignId === campaignId && c.status === "approved",
      );
    },

    async allCreativesForCampaign(campaignId) {
      return [...creatives.values()].filter((c) => c.campaignId === campaignId);
    },

    async recordServe(serve) {
      serves.set(serve.serveId, serve);
    },

    async findServe(uid, creativeId, at, servedBy) {
      return [...serves.values()]
        .filter((s) => s.uid === uid && s.creativeId === creativeId && s.expiresAt > at &&
          (servedBy === undefined || s.servedAt <= servedBy))
        .sort((a, b) => b.servedAt - a.servedAt)[0] ?? null;
    },

    async marketPriceHistory(since) {
      const buckets = new Map<number, { total: bigint; count: bigint }>();
      for (const serve of serves.values()) {
        if (serve.test === true || serve.servedAt < since || serve.clearingCpmMicros <= 0n) continue;
        const at = Math.floor(serve.servedAt / 3_600_000) * 3_600_000;
        const bucket = buckets.get(at) ?? { total: 0n, count: 0n };
        bucket.total += serve.clearingCpmMicros;
        bucket.count += 1n;
        buckets.set(at, bucket);
      }
      return [...buckets.entries()]
        .sort(([a], [b]) => a - b)
        .map(([at, bucket]) => ({ at, clearingCpmMicros: bucket.total / bucket.count }));
    },

    async createReceiptIfAbsent(receipt) {
      if (receipts.has(receipt.receiptId)) return false;
      receipts.set(receipt.receiptId, receipt);
      return true;
    },

    async settleReceipt({ receipt, earning }) {
      if (receipts.has(receipt.receiptId)) return false;
      if (entries.some((entry) => entry.entryId === earning.entryId)) {
        throw new Error(`ledger entry ${earning.entryId} already exists`);
      }

      const current = balances.get(earning.uid) ?? EMPTY_BALANCE;
      const nextBalance = applyEntry(current, earning);
      const nextSpend = (spend.get(receipt.campaignId) ?? 0n) + receipt.costMicros;

      // Apply only after every validation/calculation succeeds. This mirrors the database
      // transaction: callers never observe a receipt without all of its money movements.
      receipts.set(receipt.receiptId, receipt);
      entries.push(earning);
      balances.set(earning.uid, nextBalance);
      spend.set(receipt.campaignId, nextSpend);
      return true;
    },

    async seriesForAdvertiser(advertiserId, since): Promise<SeriesPoint[]> {
      const mine = new Set<string>();
      for (const c of campaigns.values()) if (c.advertiserId === advertiserId) mine.add(c.campaignId);

      // Keyed by day and campaign together, which is the grain the chart reads.
      const buckets = new Map<string, SeriesPoint>();

      for (const r of receipts.values()) {
        // Test cards excluded, as in `statsForCampaign`.
        if (!mine.has(r.campaignId) || r.createdAt < since || r.costMicros === 0n) continue;

        const day = utcDay(r.createdAt);
        const key = `${day} ${r.campaignId}`;
        const point = buckets.get(key) ?? {
          day,
          campaignId: r.campaignId,
          impressions: 0,
          clicks: 0,
          spentMicros: 0n,
        };

        if (r.outcome === "click") point.clicks += 1;
        else point.impressions += 1;
        point.spentMicros += r.costMicros;

        buckets.set(key, point);
      }

      return [...buckets.values()].sort(
        (a, b) => a.day.localeCompare(b.day) || a.campaignId.localeCompare(b.campaignId),
      );
    },

    async addActivity(delta) {
      const key = `${delta.uid} ${delta.day}`;
      const current = activity.get(key);
      const seenAt = activitySeen.get(key);
      activitySeen.set(key, { firstAt: seenAt?.firstAt ?? delta.at, lastAt: Math.max(seenAt?.lastAt ?? delta.at, delta.at) });

      if (current === undefined) {
        const { uid: _uid, at: _at, ...day } = delta;
        activity.set(key, { ...day });
        return;
      }

      activity.set(key, {
        day: current.day,
        manualChars: current.manualChars + delta.manualChars,
        agentChars: current.agentChars + delta.agentChars,
        acceptedEdits: current.acceptedEdits + delta.acceptedEdits,
        rejectedEdits: current.rejectedEdits + delta.rejectedEdits,
        // Not a sum: the client sends the day's distinct file count, and a file edited
        // twice in a day is one file. The larger of the two is the closest honest answer
        // without storing filenames, which is exactly what we refuse to store.
        filesTouched: Math.max(current.filesTouched, delta.filesTouched),
        activeMs: current.activeMs + delta.activeMs,
        sessions: current.sessions + delta.sessions,
      });
    },

    async activityForUser(uid, sinceDay) {
      const prefix = `${uid} `;
      return [...activity.entries()]
        .filter(([key, day]) => key.startsWith(prefix) && day.day >= sinceDay)
        .map(([, day]) => day)
        .sort((a, b) => b.day.localeCompare(a.day));
    },

    async recordMilestones(uid, items) {
      for (const item of items) {
        const key = `${uid}\u0000${item.name}`;
        const current = milestones.get(key);
        milestones.set(key, current === undefined
          ? { uid, name: item.name, firstAt: item.at, lastAt: item.at }
          : { uid, name: item.name, firstAt: Math.min(current.firstAt, item.at), lastAt: Math.max(current.lastAt, item.at) });
        const day = utcDay(item.at);
        const dayKey = `${uid}\u0000${day}`;
        const onDay = milestoneDays.get(dayKey);
        milestoneDays.set(dayKey, onDay === undefined
          ? { uid, day, firstAt: item.at, lastAt: item.at }
          : { uid, day, firstAt: Math.min(onDay.firstAt, item.at), lastAt: Math.max(onDay.lastAt, item.at) });
      }
    },

    async appendEntryAndUpdateBalance(entry) {
      if (entries.some((e) => e.entryId === entry.entryId)) {
        throw new Error(`ledger entry ${entry.entryId} already exists`);
      }
      entries.push(entry);
      const current = balances.get(entry.uid) ?? EMPTY_BALANCE;
      balances.set(entry.uid, applyEntry(current, entry));
    },

    async getBalance(uid) {
      return balances.get(uid) ?? EMPTY_BALANCE;
    },

    async listEntries(uid, page: Page): Promise<EntryPage> {
      const mine = entries
        .filter((e) => e.uid === uid)
        .sort((a, b) => b.createdAt - a.createdAt || b.entryId.localeCompare(a.entryId));

      const start = page.cursor === null ? 0 : mine.findIndex((e) => e.entryId === page.cursor) + 1;
      const rows = mine.slice(start, start + page.limit);
      const last = rows.at(-1);
      const more = start + rows.length < mine.length;

      return { rows, nextCursor: more && last !== undefined ? last.entryId : null };
    },

    async addSpend(campaignId, micros) {
      spend.set(campaignId, (spend.get(campaignId) ?? 0n) + micros);
    },

    async getSpend(campaignId) {
      return spend.get(campaignId) ?? 0n;
    },

    async bumpRequestCount(uid, windowStart) {
      const key = `${uid}:${windowStart}`;
      const next = (requestCounts.get(key) ?? 0) + 1;
      requestCounts.set(key, next);
      return next;
    },

    async createCreditOrder(order) {
      if (creditOrders.has(order.orderId)) throw new Error(`credit order ${order.orderId} exists`);
      creditOrders.set(order.orderId, order);
    },

    async getCreditOrder(orderId) {
      return creditOrders.get(orderId) ?? null;
    },

    async putCreditOrder(order) {
      creditOrders.set(order.orderId, order);
    },

    async listCreditOrders(advertiserId) {
      return [...creditOrders.values()]
        .filter((order) => order.advertiserId === advertiserId)
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    async applyCreditEvent(event) {
      const objectId =
        event.type === "purchase"
          ? `purchase:${event.paymentId}`
          : event.type === "refund"
            ? `refund:${event.refundId}`
            : `${event.type}:${event.disputeId}`;
      if (providerWebhookIds.has(event.webhookId) || providerObjectIds.has(objectId)) {
        return { applied: false, reason: "duplicate" };
      }

      const order =
        event.type === "purchase"
          ? creditOrders.get(event.orderId)
          : [...creditOrders.values()].find((candidate) => candidate.providerPaymentId === event.paymentId);
      if (order === undefined) return { applied: false, reason: "ignored" };
      const advertiser = advertisers.get(order.advertiserId);
      if (advertiser === undefined) return { applied: false, reason: "ignored" };

      providerWebhookIds.add(event.webhookId);
      providerObjectIds.add(objectId);

      if (event.type === "purchase") {
        const valid =
          order.amountMicros === event.amountMicros &&
          order.currency === event.currency &&
          order.providerSessionId === event.sessionId &&
          order.status === "checkout_created";
        if (!valid) {
          creditOrders.set(order.orderId, { ...order, status: "review_required" });
          return { applied: false, reason: "review_required" };
        }
        advertisers.set(advertiser.advertiserId, {
          ...advertiser,
          fundedMicros: advertiser.fundedMicros + order.amountMicros,
        });
        creditOrderNet.set(order.orderId, order.amountMicros);
        creditOrders.set(order.orderId, {
          ...order,
          status: "paid",
          providerPaymentId: event.paymentId,
        });

        // The first-deposit match (advertiserOffer.ts), as the SQL grants it: once per
        // advertiser and per owner, as its own paid order with its own net.
        const owners = new Set(advertiser.ownerUids);
        const alreadyMatched = [...creditOrders.values()].some((candidate) => {
          if (!isBonusOrder(candidate.orderId)) return false;
          const holder = advertisers.get(candidate.advertiserId);
          return candidate.advertiserId === advertiser.advertiserId || (holder?.ownerUids ?? []).some((uid) => owners.has(uid));
        });
        const match = matchFor(await advertiserOffer.get(), Date.now(), order.amountMicros, alreadyMatched);
        if (match > 0n) {
          const credited = advertisers.get(advertiser.advertiserId) ?? advertiser;
          advertisers.set(advertiser.advertiserId, { ...credited, fundedMicros: credited.fundedMicros + match });
          creditOrders.set(bonusOrderId(order.orderId), {
            ...order,
            orderId: bonusOrderId(order.orderId),
            amountMicros: match,
            status: "paid",
            providerSessionId: null,
            checkoutUrl: null,
            providerPaymentId: null,
          });
          creditOrderNet.set(bonusOrderId(order.orderId), match);
        }
        return { applied: true, reason: "applied", advertiserId: advertiser.advertiserId };
      }

      // What this order still counts for. Two ceilings apply to a reversal and the order's
      // is the one that used to be missing: a refund can never take back more than this
      // order was worth, however much the event claims.
      const net = creditOrderNet.get(order.orderId) ?? 0n;

      let delta = 0n;
      if (event.type === "refund" || event.type === "dispute-opened") {
        const absorbable = net > 0n ? net : 0n;
        const funded = advertiser.fundedMicros > 0n ? advertiser.fundedMicros : 0n;
        const ceiling = absorbable < funded ? absorbable : funded;
        const removed = event.amountMicros < ceiling ? event.amountMicros : ceiling;
        delta = -removed;
        if (event.type === "dispute-opened") disputeDebits.set(event.disputeId, removed);
      } else if (event.type === "dispute-release") {
        delta = disputeDebits.get(event.disputeId) ?? 0n;
      }
      // `dispute-final` moves nothing: the money left when the dispute opened. It still
      // settles the order below, which is the whole point - it used to fall through to a
      // recompute that marked a lost chargeback as `paid`.
      creditOrderNet.set(order.orderId, net + delta);

      // Money going back takes the match with it, and a won dispute returns it.
      const bonusId = bonusOrderId(order.orderId);
      const bonus = creditOrders.get(bonusId);
      let bonusDelta = 0n;
      const disputeKey = event.type === "refund" ? `refund:${event.refundId}` : event.type === "dispute-final" ? "" : `dispute:${event.disputeId}`;
      if (bonus !== undefined && (event.type === "refund" || event.type === "dispute-opened")) {
        const bonusNet = creditOrderNet.get(bonusId) ?? 0n;
        const left = advertiser.fundedMicros + delta;
        const ceiling = left > 0n ? left : 0n;
        const taken = bonusNet > 0n ? (bonusNet < ceiling ? bonusNet : ceiling) : 0n;
        bonusDelta = -taken;
        creditOrderNet.set(bonusId, bonusNet - taken);
        bonusDebits.set(disputeKey, taken);
        creditOrders.set(bonusId, { ...bonus, status: "reversed" });
      } else if (bonus !== undefined && event.type === "dispute-release") {
        const back = bonusDebits.get(disputeKey) ?? 0n;
        bonusDelta = back;
        creditOrderNet.set(bonusId, (creditOrderNet.get(bonusId) ?? 0n) + back);
        if (back > 0n) creditOrders.set(bonusId, { ...bonus, status: "paid" });
      }

      const fundedMicros = advertiser.fundedMicros + delta + bonusDelta;
      const underfunded = fundedMicros < advertiser.reservedMicros;
      advertisers.set(advertiser.advertiserId, {
        ...advertiser,
        fundedMicros,
        status: underfunded ? "suspended" : advertiser.status,
      });
      if (underfunded) {
        for (const [campaignId, campaign] of campaigns) {
          if (campaign.advertiserId === advertiser.advertiserId && campaign.status === "active") {
            campaigns.set(campaignId, { ...campaign, status: "paused" });
          }
        }
      }

      // Folded over this order's own entries, never over the advertiser's whole balance.
      const orderNet = net + delta;
      creditOrders.set(order.orderId, {
        ...order,
        status:
          event.type === "dispute-opened"
            ? "disputed"
            : event.type === "dispute-final"
              ? "reversed"
              : orderNet <= 0n
                ? "reversed"
                : orderNet < order.amountMicros
                  ? "partially_reversed"
                  : "paid",
      });
      return { applied: true, reason: "applied", advertiserId: advertiser.advertiserId };
    },

    async createReport(report) {
      reports.set(report.reportId, report);
    },

    async adminOverview() {
      const pending = [...withdrawals.values()].filter((row) =>
        row.status === "requested" || row.status === "approved",
      );
      return {
        creativesWaiting: [...creatives.values()].filter((row) => row.status === "pending").length,
        withdrawalsPending: pending.length,
        pendingWithdrawalMicros: pending.reduce((total, row) => total + row.amountMicros, 0n).toString(),
        reportsOpen: [...reports.values()].filter((row) => row.status !== "closed").length,
        advertisers: advertisers.size,
        noticesActive: [...notices.values()].filter((row) => row.active).length,
      };
    },

    async listReports(page: Page): Promise<ReportPage> {
      const all = [...reports.values()].sort(
        (a, b) => b.createdAt - a.createdAt || b.reportId.localeCompare(a.reportId),
      );
      const start = page.cursor === null ? 0 : all.findIndex((r) => r.reportId === page.cursor) + 1;
      const rows = all.slice(start, start + page.limit);
      const last = rows.at(-1);
      const more = start + rows.length < all.length;
      return { rows, nextCursor: more && last !== undefined ? last.reportId : null };
    },

    async getReport(reportId) {
      const found = reports.get(reportId);
      return found === undefined ? null : { ...found };
    },

    async setReportStatus(reportId, status) {
      const found = reports.get(reportId);
      if (found === undefined) return false;
      reports.set(reportId, { ...found, status });
      return true;
    },

    async deleteReport(reportId) {
      return reports.delete(reportId);
    },

    async getPayoutProfile(uid) {
      return payoutProfiles.get(uid) ?? null;
    },

    async putPayoutProfile(profile) {
      payoutProfiles.set(profile.uid, profile);
    },

    async getPayoutCorridor(country, currency) {
      return payoutCorridors.get(`${country}:${currency}`) ?? null;
    },

    async putPayoutCorridor(corridor) {
      payoutCorridors.set(`${corridor.country}:${corridor.currency}`, corridor);
    },

    async listPayoutCorridors(enabledOnly) {
      return [...payoutCorridors.values()]
        .filter((corridor) => !enabledOnly || corridor.enabled)
        .sort((a, b) => a.country.localeCompare(b.country) || a.currency.localeCompare(b.currency));
    },

    async createWithdrawal(withdrawal) {
      withdrawals.set(withdrawal.withdrawalId, withdrawal);
    },

    /*
     * One synchronous block after the replay check, so no other request can interleave
     * between the balance check and the moves - the in-memory stand-in for the SQL's lock.
     */
    async convertEarningsToCredits(input) {
      const key = `${input.uid} ${input.requestId}`;
      const previous = conversions.get(key);
      if (previous !== undefined) {
        if (previous.earningsMicros !== input.earningsMicros) return { status: "conflict" };
        return {
          status: "replayed",
          conversion: previous,
          availableMicros: (balances.get(input.uid) ?? EMPTY_BALANCE).availableMicros,
          creditBalanceMicros: BigInt((await tagflow.getModelWallet(input.uid, input.now)).balanceMicros),
        };
      }
      const today = [...conversions.values()]
        .filter((row) => row.uid === input.uid && row.createdAt >= input.dayStart)
        .reduce((sum, row) => sum + row.earningsMicros, 0n);
      if (today + input.earningsMicros > input.dailyCapMicros) return { status: "daily-cap", convertedTodayMicros: today };
      const current = balances.get(input.uid) ?? EMPTY_BALANCE;
      if (current.availableMicros < input.earningsMicros) return { status: "insufficient-funds", availableMicros: current.availableMicros };
      if (entries.some((candidate) => candidate.entryId === input.entry.entryId)) {
        throw new Error(`ledger entry ${input.entry.entryId} already exists`);
      }
      const conversion: EarningsConversionRecord = {
        requestId: input.requestId,
        uid: input.uid,
        earningsMicros: input.earningsMicros,
        creditMicros: input.creditMicros,
        createdAt: input.now,
      };
      entries.push(input.entry);
      const next = applyEntry(current, input.entry);
      balances.set(input.uid, next);
      conversions.set(key, conversion);
      const creditBalance = tagflow.creditFromEarnings(input.uid, Number(input.creditMicros), key, input.now);
      return { status: "converted", conversion, availableMicros: next.availableMicros, creditBalanceMicros: BigInt(creditBalance) };
    },

    async earningsConvertedSince(uid, dayStart) {
      return [...conversions.values()]
        .filter((row) => row.uid === uid && row.createdAt >= dayStart)
        .reduce((sum, row) => sum + row.earningsMicros, 0n);
    },

    async reserveWithdrawal(withdrawal, entry) {
      const inFlight = [...withdrawals.values()].some(
        (row) => row.uid === withdrawal.uid && (row.status === "requested" || row.status === "approved"),
      );
      if (inFlight) return "in-flight";
      const current = balances.get(withdrawal.uid) ?? EMPTY_BALANCE;
      if (current.availableMicros < withdrawal.amountMicros) return "insufficient-funds";
      if (entries.some((candidate) => candidate.entryId === entry.entryId)) {
        throw new Error(`ledger entry ${entry.entryId} already exists`);
      }
      withdrawals.set(withdrawal.withdrawalId, withdrawal);
      entries.push(entry);
      balances.set(withdrawal.uid, applyEntry(current, entry));
      return "created";
    },

    async transitionWithdrawal(input) {
      const current = withdrawals.get(input.withdrawalId);
      if (current === undefined || !input.expectedStatuses.includes(current.status)) return false;
      if (input.entry !== undefined) {
        if (entries.some((candidate) => candidate.entryId === input.entry?.entryId)) return false;
        const balance = balances.get(current.uid) ?? EMPTY_BALANCE;
        entries.push(input.entry);
        balances.set(current.uid, applyEntry(balance, input.entry));
      }
      withdrawals.set(input.withdrawalId, {
        ...current,
        status: input.status,
        decidedAt: input.decidedAt,
        decidedBy: input.decidedBy,
        providerRef: input.providerRef,
        note: input.note,
        evidence: input.evidence ?? null,
      });
      return true;
    },

    async getWithdrawal(withdrawalId) {
      return withdrawals.get(withdrawalId) ?? null;
    },

    async putWithdrawal(withdrawal) {
      withdrawals.set(withdrawal.withdrawalId, withdrawal);
    },

    async withdrawalsForUser(uid) {
      return [...withdrawals.values()]
        .filter((w) => w.uid === uid)
        .sort((a, b) => b.createdAt - a.createdAt || b.withdrawalId.localeCompare(a.withdrawalId));
    },

    async listWithdrawals(status, page: Page): Promise<WithdrawalPage> {
      const all = [...withdrawals.values()]
        .filter((w) => status === null || w.status === status)
        .sort((a, b) => b.createdAt - a.createdAt || b.withdrawalId.localeCompare(a.withdrawalId));
      const start =
        page.cursor === null ? 0 : all.findIndex((w) => w.withdrawalId === page.cursor) + 1;
      const rows = all.slice(start, start + page.limit);
      const last = rows.at(-1);
      const more = start + rows.length < all.length;
      return { rows, nextCursor: more && last !== undefined ? last.withdrawalId : null };
    },

    async listUsers(page: Page): Promise<UserPage> {
      const all = [...users.values()].sort((a, b) => b.createdAt - a.createdAt || a.uid.localeCompare(b.uid));
      const start = page.cursor === null ? 0 : all.findIndex((u) => u.uid === page.cursor) + 1;
      const rows = all.slice(start, start + page.limit);
      const last = rows.at(-1);
      const more = start + rows.length < all.length;
      return { rows, nextCursor: more && last !== undefined ? last.uid : null };
    },

    async listAdvertisers() {
      return [...advertisers.values()].sort((a, b) => b.createdAt - a.createdAt);
    },

    async putNotice(notice) {
      notices.set(notice.noticeId, notice);
    },

    async getNotice(noticeId) {
      return notices.get(noticeId) ?? null;
    },

    async listNotices(options) {
      return [...notices.values()]
        .filter((n) => !options.activeOnly || n.active)
        .sort((a, b) => b.createdAt - a.createdAt);
    },

    async listStatusIncidents() {
      return [...statusIncidents.values()].sort((a, b) => b.createdAt - a.createdAt);
    },

    async listStatusIncidentUpdates() {
      return [...statusIncidentUpdates.values()].sort((a, b) => b.createdAt - a.createdAt);
    },

    async getStatusIncident(incidentId) {
      return statusIncidents.get(incidentId) ?? null;
    },

    async createStatusIncident(incident, firstUpdate) {
      statusIncidents.set(incident.incidentId, incident);
      statusIncidentUpdates.set(firstUpdate.updateId, firstUpdate);
    },

    async addStatusIncidentUpdate(incidentId, update) {
      const incident = statusIncidents.get(incidentId);
      if (incident === undefined) return false;
      // Same rule as status_add_incident_update: a reopen clears the resolution time.
      statusIncidents.set(incidentId, {
        ...incident,
        status: update.status,
        updatedAt: update.createdAt,
        resolvedAt: update.status === "resolved" ? update.createdAt : null,
      });
      statusIncidentUpdates.set(update.updateId, update);
      return true;
    },

    async creativesByStatus(status) {
      return [...creatives.values()].filter((c) => c.status === status);
    },

    async putPost(post) {
      posts.set(post.slug, post);
    },

    async getPost(slug) {
      return posts.get(slug) ?? null;
    },

    async listPosts(options) {
      return [...posts.values()]
        .filter((p) => !options.publishedOnly || p.status === "published")
        .sort((a, b) => (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt));
    },

    async putRelease(release) {
      releases.set(release.version, release);
    },

    async getRelease(version) {
      return releases.get(version) ?? null;
    },

    async listReleases(options) {
      return [...releases.values()]
        .filter((r) => !options.publishedOnly || r.status === "published")
        .sort((a, b) => (b.publishedAt ?? b.updatedAt) - (a.publishedAt ?? a.updatedAt));
    },

    async setTestServe(uid, creativeId) {
      testServes.set(uid, creativeId);
    },

    async takeTestServe(uid) {
      const found = testServes.get(uid) ?? null;
      if (found !== null) testServes.delete(uid);
      return found;
    },

    async getConfig() {
      return config;
    },

    async putConfig(next) {
      config = next;
    },

    async recordModelOutcomes(day, items) {
      for (const item of items) {
        const key = [day, item.provider, item.model, item.outcome].join(" ");
        const row = modelOutcomes.get(key) ?? { day, provider: item.provider, model: item.model, outcome: item.outcome, count: 0, totalMs: 0 };
        row.count += 1;
        row.totalMs += item.ms;
        modelOutcomes.set(key, row);
      }
    },

    async modelOutcomesSince(day) {
      return [...modelOutcomes.values()].filter((row) => row.day >= day).map((row) => ({ ...row }));
    },

    async getModelCatalog() {
      return modelCatalog;
    },

    async putModelCatalog(record) {
      modelCatalog = structuredClone(record);
    },

    async getReferralConfig() {
      return { ...referralConfig, houseAdvertiserIds: [...referralConfig.houseAdvertiserIds] };
    },

    async putReferralConfig(next) {
      referralConfig = { ...next, houseAdvertiserIds: [...next.houseAdvertiserIds] };
    },

    async getRefCode(code) {
      const found = refCodes.get(code);
      return found === undefined ? null : { ...found };
    },

    async refCodeForOwner(uid) {
      for (const record of refCodes.values()) if (record.ownerUid === uid) return { ...record };
      return null;
    },

    async createRefCode(record) {
      // The primary key and the unique owner index, both, as the table enforces them.
      if (refCodes.has(record.code)) return false;
      if (record.ownerUid !== null && [...refCodes.values()].some((r) => r.ownerUid === record.ownerUid)) return false;
      refCodes.set(record.code, { ...record });
      return true;
    },

    async updateRefCode(code, patch) {
      const current = refCodes.get(code);
      if (current === undefined) return null;
      const next: RefCodeRecord = {
        ...current,
        ...(patch.label !== undefined ? { label: patch.label } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
        ...(patch.showName !== undefined ? { showName: patch.showName } : {}),
      };
      refCodes.set(code, next);
      return { ...next };
    },

    async listCampaignCodes() {
      return [...refCodes.values()]
        .filter((r) => r.ownerUid === null)
        .sort((a, b) => b.createdAt - a.createdAt || a.code.localeCompare(b.code))
        .map((r) => ({ ...r }));
    },

    async getAttribution(kind, subjectId) {
      const found = attributions.get(attributionKey(kind, subjectId));
      return found === undefined ? null : { ...found };
    },

    async createAttribution(record) {
      const key = attributionKey(record.subjectKind, record.subjectId);
      if (attributions.has(key)) return false;
      attributions.set(key, { ...record });
      return true;
    },

    async settleReferrals(day, now) {
      const shares = planReferralShares({
        day,
        config: referralConfig,
        receipts: receipts.values(),
        campaignAdvertiser: campaignAdvertiser(),
        attributions: attributions.values(),
        userStatus: new Map([...users.values()].map((u) => [u.uid, u.status])),
        badAdvertisers: new Set(
          [...creditOrders.values()].filter((o) => BAD_ORDER_STATUSES.includes(o.status)).map((o) => o.advertiserId),
        ),
      });

      let referrers = 0;
      let micros = 0n;
      for (const entry of entriesForShares(day, now, shares)) {
        // The entry id is the idempotency, exactly as the table's primary key is.
        if (entries.some((e) => e.entryId === entry.entryId)) continue;
        entries.push(entry);
        balances.set(entry.uid, applyEntry(balances.get(entry.uid) ?? EMPTY_BALANCE, entry));
        referralShares.push(...shares.filter((s) => s.referrerUid === entry.uid));
        referrers += 1;
        micros += entry.micros;
      }
      return { referrers, micros };
    },

    async referralSummary(uid, now) {
      return summarizeReferrer({
        uid,
        now,
        attributions: attributions.values(),
        sightings: allSightings(),
        entries: entries.filter((e) => e.uid === uid),
      });
    },

    async referralSourceFacts(since) {
      return sourceFactsFrom({
        since,
        users: users.values(),
        attributions: attributions.values(),
        sightings: allSightings(),
        receipts: receipts.values(),
        campaignAdvertiser: campaignAdvertiser(),
        houseAdvertiserIds: referralConfig.houseAdvertiserIds,
        shares: referralShares,
      });
    },

    async referralsForUser(uid) {
      const invitedBy = attributions.get(attributionKey("user", uid));
      return {
        invitedBy: invitedBy === undefined ? null : { ...invitedBy },
        invited: [...attributions.values()]
          .filter((a) => a.referrerUid === uid)
          .sort((a, b) => b.claimedAt - a.claimedAt || a.subjectId.localeCompare(b.subjectId))
          .map((a) => ({ ...a })),
      };
    },

    async writeAudit(record) {
      audit.push(record);
    },

    async listAudit() {
      return [...audit];
    },

    async isAdmin(email) {
      return admins.has(email.toLowerCase());
    },

    async listAdmins() {
      return [...admins.values()].sort((a, b) => b.addedAt - a.addedAt || a.email.localeCompare(b.email));
    },

    async addAdmin(record) {
      const email = record.email.toLowerCase();
      if (admins.has(email)) return false;
      admins.set(email, { ...record, email });
      return true;
    },

    async removeAdmin(email) {
      return admins.delete(email.toLowerCase());
    },

    async countAdmins() {
      return admins.size;
    },

    /*
     * Account deletion (accountDeletion.ts), as `delete_account` does it in Postgres (migration
     * 20261129120000): rows only about this person go, money records stay with no name or email,
     * unpaid earnings are forfeited by a ledger entry, and the user row becomes a tombstone.
     */
    accountDeletion: {
      async renewingSubscriptions(uid, now) {
        return (await tagflow.listActiveSubscriptions(now, "", 10_000))
          .filter((one) => one.uid === uid && !one.cancelAtPeriodEnd && !["cancelled", "expired", "failed"].includes(one.status))
          .map((one) => one.subscriptionId);
      },
      async erase(uid, now) {
        const counts: Record<string, number> = {};
        const drop = <V>(name: string, map: Map<string, V>, matches: (key: string, value: V) => boolean): void => {
          let n = 0;
          for (const [key, value] of [...map]) if (matches(key, value)) { map.delete(key); n++; }
          if (n > 0) counts[name] = (counts[name] ?? 0) + n;
        };
        const keyedBy = (key: string): boolean => key.startsWith(`${uid}\u0000`) || key.startsWith(`${uid} `) || key.startsWith(`${uid}:`);
        drop("serves", serves, (_key, serve) => serve.uid === uid);
        drop("activity_daily", activity, keyedBy);
        drop("activity_seen", activitySeen, keyedBy);
        drop("milestones", milestones, keyedBy);
        drop("milestone_days", milestoneDays, keyedBy);
        drop("request_counts", requestCounts, keyedBy);
        drop("reports", reports, (_key, report) => report.uid === uid);
        drop("payout_profiles", payoutProfiles, (key) => key === uid);
        drop("test_serves", testServes, (key) => key === uid);
        counts["tagflow"] = tagflow.eraseTagflowAccount(uid);

        // Kept for the books, with no name, address or bank details on them.
        for (const [id, withdrawal] of withdrawals) {
          if (withdrawal.uid !== uid) continue;
          withdrawals.set(id, { ...withdrawal, destination: { ...withdrawal.destination, legalName: "", email: null, bankDetails: null, fields: {} } });
          counts["withdrawals_anonymised"] = (counts["withdrawals_anonymised"] ?? 0) + 1;
        }
        for (const [code, record] of refCodes) {
          if (record.ownerUid === uid && (record.active || record.showName)) refCodes.set(code, { ...record, active: false, showName: false });
        }

        // Unpaid earnings are forfeited, in the ledger rather than by editing the balance.
        const balance = balances.get(uid) ?? EMPTY_BALANCE;
        if (balance.availableMicros > 0n) {
          const entry: LedgerEntry = {
            entryId: `account-deleted-${uid}`, uid, kind: "adjustment", micros: -balance.availableMicros, refId: null,
            createdAt: now, description: "Account deleted: unpaid earnings forfeited", reason: "account-deleted", adminUid: uid,
          };
          if (!entries.some((existing) => existing.entryId === entry.entryId)) {
            entries.push(entry);
            balances.set(uid, applyEntry(balance, entry));
            counts["earnings_forfeited_micros"] = Number(balance.availableMicros);
          }
        }

        const user = users.get(uid);
        users.set(uid, { uid, status: "deleted", createdAt: user?.createdAt ?? now });
        audit.push({ adminUid: uid, action: "account-deleted", subjectUid: uid, at: now });
        return counts;
      },
    },
  };
}
