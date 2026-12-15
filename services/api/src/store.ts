/**
 * The persistence port.
 *
 * Spec D2: every persistence operation goes through this interface, following ad-core
 * decision #3 - which put Firebase auth behind an injected transport so it could be built
 * and tested with no Firebase project in existence. The same trick makes this whole slice
 * buildable before a GCP account exists, and keeps CI free of cloud credentials forever.
 *
 * Implementations: `memoryStore.ts` for tests, `adapters/supabaseStore.ts` for production.
 */
import type { Balance, LedgerEntry } from "./ledger.ts";
import type { ModelCatalogRecord } from "./modelCatalogTypes.ts";
import type { StatusIncidentRecord, StatusIncidentUpdateRecord } from "./status.ts";
import type { TagflowStore } from "./tagflowTypes.ts";

export interface Clock {
  now(): number;
}

export interface IdGen {
  next(prefix: string): string;
}

/** `deleted` is a tombstone: the person deleted the account (accountDeletion.ts); no identity is kept on it. */
export type UserStatus = "active" | "banned" | "deleted";

export interface UserRecord {
  uid: string;
  status: UserStatus;
  createdAt: number;
  linkedAt?: number;
  /**
   * Who they are, as the verified token last described them.
   *
   * All optional, and usually absent. First launch signs in anonymously with no UI, so an
   * anonymous account never has any of these - `undefined` means "never been told", which
   * is a different fact from "told us nothing" and has to stay distinguishable.
   */
  email?: string;
  displayName?: string;
  photoUrl?: string;
  /**
   * Whether the provider says it confirmed the address belongs to them.
   *
   * Stored rather than read from the token at the point of use because the one place that
   * needs it - deciding whether somebody may be paid - is not the place the token is
   * verified. An address the provider never checked is an address anybody can claim, so
   * a payout to one is a payout to whoever typed it.
   */
  emailVerified?: boolean;
}

export interface AdvertiserRecord {
  advertiserId: string;
  name: string;
  ownerUids: string[];
  status: "active" | "suspended";
  /** Money paid in, via Dodo. Only ever increased by a settled payment. */
  fundedMicros: bigint;
  /** Committed to active campaign budgets, so two campaigns cannot spend the same dollar. */
  reservedMicros: bigint;
  createdAt: number;
}

export interface CampaignRecord {
  campaignId: string;
  advertiserId: string;
  name: string;
  createdAt: number;
  cpmMicros: bigint;
  budgetMicros: bigint;
  targetTags: string[];
  status: "active" | "paused" | "ended";
}

export type CampaignCommitmentResult =
  | { ok: true; campaign: CampaignRecord }
  | { ok: false; reason: "not-found" | "insufficient-funds" | "invalid-state" };

/** Why a budget move between two campaigns was refused; see `campaignBudget.ts`. */
export type CampaignBudgetMoveRefusal =
  | "not-found"
  | "invalid-state"
  | "insufficient-funds"
  /** More than the source campaign has left unspent. */
  | "exceeds-unspent"
  /** It would take the destination past the largest budget a campaign may carry. */
  | "budget-limit";

export type CampaignBudgetMoveResult =
  | { ok: true; advertiser: AdvertiserRecord; from: CampaignRecord; to: CampaignRecord }
  | { ok: false; reason: CampaignBudgetMoveRefusal };

export interface CreativeRecord {
  creativeId: string;
  campaignId: string;
  advertiser: string;
  headline: string;
  body: string | null;
  clickUrl: string;
  logoLight: string;
  logoDark: string;
  status: "approved" | "pending" | "rejected";
}

export interface AssetRecord {
  contentType: string;
  bytes: Uint8Array;
}

export interface ServeRecord {
  serveId: string;
  uid: string;
  creativeId: string;
  campaignId: string;
  servedAt: number;
  expiresAt: number;
  /** The advertiser's maximum bid when this impression was auctioned. */
  maxBidCpmMicros: bigint;
  /** The second-price auction result captured at serve time. */
  clearingCpmMicros: bigint;
  /** Exact advertiser charge for this impression. Receipts must use this snapshot. */
  costMicros: bigint;
  /**
   * An admin test serve. Its receipt is acknowledged and recorded but never bills the
   * advertiser or credits the user - testing delivery must not move anyone's money.
   */
  test?: boolean;
}

export interface ReceiptRecord {
  receiptId: string;
  uid: string;
  creativeId: string;
  campaignId: string;
  outcome: string;
  creditedMicros: bigint;
  /** What the advertiser was charged. The user's credit is a share of this. */
  costMicros: bigint;
  /** When it was verified. Without this every advertiser figure is a lifetime total. */
  createdAt: number;
}

/**
 * An invite code: one per account that has ever looked for theirs, plus the ones the
 * operators make for their own posts and ads.
 *
 * One namespace for both, so a link is a link - `/i/<code>` does not need to know which
 * kind it is to work. `ownerUid` null is the whole difference: a campaign code earns
 * nobody anything, it only tells the Sources report where people came from.
 */
export interface RefCodeRecord {
  code: string;
  ownerUid: string | null;
  label: string;
  active: boolean;
  /** Whether the invite page may say "Sinan invited you". The owner's choice. */
  showName: boolean;
  createdAt: number;
}

export type AttributionKind = "user" | "advertiser";
export type AttributionHow = "clipboard" | "paste" | "web" | "portal";

/**
 * Who arrived through which code. Written once and never changed.
 *
 * `referrerUid` is copied off the code at claim time rather than looked up later, so
 * nothing that happens to a code afterwards can change who earns from a claim.
 */
export interface AttributionRecord {
  subjectKind: AttributionKind;
  subjectId: string;
  code: string;
  referrerUid: string | null;
  how: AttributionHow;
  claimedAt: number;
}

/**
 * The referral programme's terms. Its own record, not more columns on `ServingConfig`:
 * that row is read on every serve with a fixed column list, and a deploy that ran ahead
 * of the migration would have broken serving to add a feature nobody had used yet.
 */
export interface ReferralConfig {
  /** Of the cost of every paid view an invited person sees. Whole percent. */
  userPercent: bigint;
  /** Of what a referred advertiser spends. Whole percent. */
  advertiserPercent: bigint;
  /** How long a claim earns, from the moment it was made. Days, so SQL and TS agree exactly. */
  windowDays: number;
  /** How long after an account is made it may still claim a code. */
  claimDays: number;
  /** ADCode's own advertisers. Their spend is ADCode paying itself, so it never pays a share. */
  houseAdvertiserIds: string[];
}

export const DEFAULT_REFERRAL_CONFIG: ReferralConfig = {
  userPercent: 10n,
  advertiserPercent: 5n,
  windowDays: 365,
  claimDays: 14,
  houseAdvertiserIds: [],
};

/** Why a referrer was paid what they were for one day: one row per person or advertiser. */
export interface ReferralShareRecord {
  day: string;
  referrerUid: string;
  subjectKind: AttributionKind;
  subjectId: string;
  /** What the views were billed. */
  baseMicros: bigint;
  /** The referrer's cut of it. */
  shareMicros: bigint;
}

/** One person or advertiser as the Sources report sees them. */
export interface SourceFact {
  /** Null for an account nobody invited - the "Unknown" row. */
  code: string | null;
  subjectKind: AttributionKind;
  subjectId: string;
  referrerUid: string | null;
  /** When they were claimed, or for Unknown, when the account was made. */
  at: number;
  seen: boolean;
  cameBack: boolean;
  /** Billed, non-house views they saw (a person) or bought (an advertiser) since `at`. */
  grossMicros: bigint;
  /** What developers were credited on those views. */
  creditedMicros: bigint;
  /** Referral shares paid on them. */
  paidMicros: bigint;
}

/** Privacy-safe hourly aggregate used by the public market chart. */
export interface MarketPricePoint {
  at: number;
  clearingCpmMicros: bigint;
}

/** One indivisible money movement produced by a verified ad receipt. */
export interface ReceiptSettlement {
  receipt: ReceiptRecord;
  earning: LedgerEntry;
}

/** What an advertiser sees for one campaign. Counts, not identities. */
export interface CampaignStats {
  campaignId: string;
  serves: number;
  impressions: number;
  clicks: number;
  spentMicros: bigint;
}

/** One UTC day of the admin growth series. */
export interface GrowthDay {
  day: string;
  /** Accounts that fetched ads, reported editor activity or reached a milestone that day. */
  active: number;
  /** Of those, accounts first seen at least a day earlier: people who came back, not that day's arrivals. */
  returning: number;
  /** Developers first seen that day. */
  joined: number;
  /** Ads shown and billed that day - not serves, most of which expire unseen. */
  adsShown: number;
}

/** One calendar week of new developers, and how many of them came back. */
export interface GrowthCohort {
  /** The Monday (UTC) the week starts on. */
  weekStart: string;
  /** Developers first seen that week. */
  joined: number;
  /** Of them, seen again at least a day after they were first seen. */
  back1d: number;
  /** Of them, seen again at least a week after they were first seen. */
  back7d: number;
}

/** How far the last 30 days' new developers got in their first day. */
export interface GrowthFunnel {
  /** Developers first seen in the last 30 days: everyone the steps are counted out of. */
  base: number;
  /** Each milestone, in the fixed order of `MILESTONES`: who reached it within a day of being first seen. */
  steps: { name: string; accounts: number }[];
  /** The main path (`FIRST_DAY_JOURNEY`), each step counting only those who reached it after the one before. */
  journey: { name: string; accounts: number }[];
}

/**
 * How many people use ADCode and how many ads it showed - the admin's numbers, with windows.
 *
 * Seen means the account fetched ads (the editor prefetches whenever it runs online),
 * reported editor activity, or reported a first-session milestone. A **developer** is an
 * account that has been seen at least once; an account that never was is counted in
 * `accounts` only. Until 2026-10-03 a race in the desktop client created a second and third
 * anonymous account at first launch that never did anything - 181 of the first 633 - and
 * counting those as developers overstated the network by about a third.
 *
 * An ad shown is a billed, non-click receipt: the same rule as `publicStats`, so the two
 * can never disagree about the lifetime total.
 */
export interface GrowthStats {
  /** Every active-status account, including ones that never did anything. */
  accounts: number;
  developers: number;
  joined7d: number;
  joined30d: number;
  active1d: number;
  active7d: number;
  active30d: number;
  /** Active in the window, on a visit at least a day after they were first seen. */
  returning1d: number;
  returning7d: number;
  adsShown: number;
  adsShown7d: number;
  adsShown30d: number;
  clicks: number;
  /** Credited to developers across every billed receipt - earned, not necessarily withdrawn. */
  creditedMicros: bigint;
  /** Withdrawals actually paid out to developers. */
  paidOutMicros: bigint;
  /** The last 30 UTC days, oldest first, today last. */
  daily: GrowthDay[];
  /** The last six calendar weeks of new developers, oldest first, this week last. */
  cohorts: GrowthCohort[];
  funnel: GrowthFunnel;
  /**
   * When the figures were counted, if not just now: Postgres counts them in the background
   * every 10 minutes (migration 20261204130000) and answers from the stored row.
   */
  countedAt?: number;
}

export type GrowthDayBaseline = Pick<GrowthStats, "developers" | "active1d" | "active7d" | "active30d" | "returning7d" | "adsShown" | "creditedMicros"> & { paidOutMicros: bigint | null };

/**
 * One campaign's numbers for one UTC day.
 *
 * The unit both advertiser charts are built from: summed across campaigns it is the
 * account-wide line, kept split it is the per-campaign one.
 */
export interface SeriesPoint {
  day: string;
  campaignId: string;
  impressions: number;
  clicks: number;
  spentMicros: bigint;
}

/**
 * A day of editing, as the desktop app saw it.
 *
 * Counts only. Nothing here can reconstruct a keystroke, a filename or a line of code -
 * the same rule the ad tags follow, for the same reason.
 */
export interface ActivityDay {
  day: string;
  manualChars: number;
  agentChars: number;
  acceptedEdits: number;
  rejectedEdits: number;
  filesTouched: number;
  activeMs: number;
  sessions: number;
}

/**
 * One flush from an editor window: what happened since the last one.
 *
 * Deltas, not totals. A second window, a crash, or a reinstall all break the assumption
 * that a client knows its own running total, and a client that under-reports a total
 * would move the number backwards. Deltas only ever add.
 */
export interface ActivityDelta extends ActivityDay {
  uid: string;
  at: number;
}

export interface ServingConfig {
  killSwitch: boolean;
  caps: { minIntervalMs?: number; dailyCap?: number };
  defaultCpmMicros: bigint;
  /** Minimum eligible advertiser bid and minimum clearing CPM. */
  floorCpmMicros: bigint;
  /** Amount placed above the next-ranked bid in the second-price auction. */
  auctionIncrementCpmMicros: bigint;
  revSharePercent: bigint;
  spendShardCount: number;
  serveTtlMs: number;
  /** Length of a rate-limit window. */
  rateWindowMs: number;
  /** Requests allowed per UID per window. Zero means unlimited. */
  requestsPerWindow: number;
}

export interface Page {
  limit: number;
  cursor: string | null;
}

export interface EntryPage {
  rows: LedgerEntry[];
  nextCursor: string | null;
}

/**
 * One settled advertiser payment.
 *
 * Keyed by the provider's webhook event id, which is what makes crediting idempotent:
 * payment providers retry, and a retry that credits twice is money invented.
 */
export type CreditOrderStatus =
  | "pending"
  | "checkout_created"
  | "paid"
  | "partially_reversed"
  | "reversed"
  | "disputed"
  | "cancelled"
  | "failed"
  | "review_required";

export interface CreditOrderRecord {
  orderId: string;
  advertiserId: string;
  amountMicros: bigint;
  currency: "USD";
  billingCountry: string;
  customerEmail: string;
  status: CreditOrderStatus;
  providerSessionId: string | null;
  checkoutUrl: string | null;
  providerPaymentId: string | null;
  createdAt: number;
  updatedAt: number;
}

export type CreditEventResult =
  | { applied: true; reason: "applied"; advertiserId: string }
  | { applied: false; reason: "duplicate" | "review_required" | "ignored" };

/**
 * A message from the operators to everyone running the editor.
 *
 * Exists because `packages/ads` is required to fail silently: when serving breaks, the
 * client shows nothing at all, which is right for a transient blip and wrong for an
 * outage people are already wondering about. This is the deliberate, human-written
 * exception - never automatic error spam.
 */
/** A link a notice offers, opened in the reader's browser. */
export interface NoticeButton {
  label: string;
  url: string;
}

export interface NoticeRecord {
  noticeId: string;
  severity: "info" | "warning";
  title: string;
  body: string;
  /** An https image shown above the text; missing shows none. */
  imageUrl?: string;
  /** What the image shows, for screen readers. */
  imageAlt?: string;
  /** Up to two links, the first drawn as the primary button. */
  buttons?: NoticeButton[];
  /** False retracts it without deleting the record, so the history stays. */
  active: boolean;
  authorUid: string;
  createdAt: number;
}

/** A blog post. Authored in the admin panel, rendered by the marketing site. */
/**
 * Where a written page appears.
 *
 * One record rather than two collections, because the difference between a blog post and
 * a documentation page is presentation, not substance: the same words about how targeting
 * works are an essay in one place and a reference in the other. Splitting them would mean
 * writing them twice and letting the two copies drift.
 */
export type PostSurface = "blog" | "docs" | "both";

export interface PostRecord {
  slug: string;
  title: string;
  description: string;
  body: string;
  status: "draft" | "published";
  /** Blog, docs, or both. Older records with no value are blog posts. */
  surface: PostSurface;
  /** The docs sidebar group this belongs under. Ignored for blog-only posts. */
  section: string;
  /** Position within its docs section. Ties break on title. */
  order: number;
  /** Slugs of related pages, for the "see also" list. */
  related: string[];
  authorUid: string;
  publishedAt: number | null;
  updatedAt: number;
}

/**
 * A release, as announced to people already running the editor.
 *
 * Separate from a blog post because it answers a different question - "what changed in the
 * version I just got" - and because the desktop client decides whether to interrupt anybody
 * based on fields a post does not have.
 */
export interface ReleaseRecord {
  /** Semver, and the key. One record per version, ever. */
  version: string;
  title: string;
  /** Markdown, as the blog uses. */
  body: string;
  /** The two or three lines worth reading, for the popup that has room for little else. */
  highlights: string[];
  /**
   * Whether this release is worth interrupting anybody about.
   *
   * False installs silently. Most releases should be false: a popup for every patch is how
   * a release note becomes something people close without reading.
   */
  announce: boolean;
  /** Bypasses the quiet-moment rules, and nothing else. Never the once-per-version rule. */
  critical: boolean;
  status: "draft" | "published";
  /** `agent` when a tool drafted it. Shown in the admin list so a human knows to read it. */
  authoredBy: "human" | "agent";
  authorUid: string;
  publishedAt: number | null;
  updatedAt: number;
}

export interface UserPage {
  rows: UserRecord[];
  nextCursor: string | null;
}

export interface ReportRecord {
  reportId: string;
  uid: string;
  kind: string;
  title: string;
  body: string;
  appVersion: string;
  platform: string;
  status: "open" | "triaged" | "closed";
  createdAt: number;
}

export interface ReportPage {
  rows: ReportRecord[];
  nextCursor: string | null;
}

export interface AdminOverview {
  creativesWaiting: number;
  withdrawalsPending: number;
  /** Open and in-progress reports, matching the feedback queue. */
  reportsOpen: number;
  advertisers: number;
  noticesActive: number;
  pendingWithdrawalMicros: string;
}

export interface AuditRecord {
  adminUid: string;
  action: string;
  subjectUid: string;
  at: number;
}

/**
 * An administrator, identified by email address.
 *
 * Email rather than uid because that is what the person doing the appointing knows, and
 * because someone can be made an admin before they have ever signed in - which a uid
 * cannot express. Always stored lowercased; `authenticate()` lowercases before comparing,
 * so a mixed-case row would simply never match anything.
 */
export interface AdminRecord {
  email: string;
  /** The uid that granted it, or `setup` for the founding administrator. */
  addedBy: string;
  addedAt: number;
}

/**
 * How somebody wants to be paid.
 *
 * Two shapes because the payout is made by hand from a Wise account, and Wise can send
 * either to a person's Wise address or to an ordinary bank account. Asking for an IBAN
 * from somebody who already has Wise is a form they abandon; offering only Wise excludes
 * everyone who does not.
 */
export type PayoutMethod = "wise-email" | "bank";

export type PayoutFieldKind =
  | "iban"
  | "bic"
  | "accountNumber"
  | "routingNumber"
  | "sortCode"
  | "ifsc"
  | "bsb"
  | "bankCode"
  | "branchCode"
  | "clabe"
  | "bankName"
  | "address"
  | "email"
  | "phone"
  | "supplemental";

export interface PayoutCorridorRecord {
  country: string;
  currency: string;
  enabled: boolean;
  requiredFields: PayoutFieldKind[];
  sourceNote: string;
  verifiedAt: number | null;
  updatedAt: number;
  updatedBy: string;
}

export interface PayoutDestination {
  method: PayoutMethod;
  /** As it appears on the account being paid. A mismatch is what makes a transfer bounce. */
  legalName: string;
  /** ISO 3166-1 alpha-2. */
  country: string;
  /** ISO 4217. What the recipient's account is denominated in. */
  currency: string;
  /** The address on their Wise account. Null unless `method` is `wise-email`. */
  email: string | null;
  /**
   * Account number, IBAN, sort code, routing number - whatever their country uses.
   *
   * Free text on purpose: bank coordinates differ by country in ways a fixed set of
   * fields gets wrong, and this is read by a human who is about to type it into Wise,
   * not by a machine. Null unless `method` is `bank`.
   */
  bankDetails: string | null;
  /** Country/currency-specific recipient fields; free-form field names are never accepted. */
  fields?: Partial<Record<PayoutFieldKind, string>>;
}

export interface PayoutProfileRecord extends PayoutDestination {
  uid: string;
  /**
   * When the holder confirmed they are 18 or older, or null if they never have.
   *
   * The terms require it to earn or withdraw, and until this field existed that
   * requirement lived only on a web page: nothing in this service records a date of birth,
   * and the `account-age` rule measures how long the account has existed, not how old its
   * holder is.
   *
   * A timestamp rather than a boolean because the question that would actually be asked is
   * "when did they confirm it", and a boolean cannot answer that.
   */
  adultConfirmedAt: number | null;
  updatedAt: number;
}

/**
 * `cancelled` is the user withdrawing their own request; `rejected` is an admin refusing
 * it. Both release the hold, and keeping them apart is the difference between a support
 * conversation and a shrug.
 */
export type WithdrawalStatus =
  | "requested"
  | "approved"
  | "paid"
  | "rejected"
  | "failed"
  | "cancelled"
  /** Sent, then bounced or recalled by the bank. The money goes back; see `returnWithdrawal`. */
  | "returned";

export interface PaidEvidence {
  provider: string;
  providerRef: string;
  sourceAmount: string;
  sourceCurrency: string;
  recipientAmount: string;
  recipientCurrency: string;
  exchangeRate: string | null;
  providerCalculatedRate: boolean;
  feeAmount: string;
  feeCurrency: string;
}

export interface WithdrawalRecord {
  withdrawalId: string;
  uid: string;
  amountMicros: bigint;
  status: WithdrawalStatus;
  /**
   * The destination as it stood when the request was made.
   *
   * A snapshot, not a reference: somebody who edits their payout details after asking to
   * be paid must not silently redirect a transfer an admin is part-way through making.
   */
  destination: PayoutDestination;
  createdAt: number;
  decidedAt: number | null;
  /** The admin who paid or refused it. Null while pending, and on a self-cancellation. */
  decidedBy: string | null;
  /** Wise's reference for the transfer. Set on `paid`, so a query can be traced. */
  providerRef: string | null;
  /** Why it was refused, in words the person who asked will read. */
  note: string | null;
  evidence?: PaidEvidence | null;
}

export interface WithdrawalPage {
  rows: WithdrawalRecord[];
  nextCursor: string | null;
}

export interface Store extends TagflowStore {
  /** Durable signed charge journal for transactional receipts; absent on legacy adapters. */
  recordReceiptPayment?(payment: import("./purchaseReceiptPayments.ts").ReceiptPayment): Promise<void>;
  /** External ad demand is optional on legacy persistence adapters. */
  adNetworks?: import("./adNetworkConfig.ts").AdNetworkStore;
  /** Zeekend cards seen on the sponsored page, for the admin's "Ads shown" (networkImpressions.ts). */
  networkImpressions?: import("./networkImpressions.ts").NetworkImpressionStore;
  /** Clicks on partner cards and ADtention lines, per network, for the admin (networkClicks.ts). */
  networkClicks?: import("./networkClicks.ts").NetworkClickStore;
  /** Accounts held for ad-farming review (earningReview.ts). Absent: nobody is held. */
  earningReviews?: import("./earningReview.ts").EarningReviewStore;
  /** Bans, email-domain blocks and sign-up flags (abuse.ts). Absent: nobody is banned this way. */
  abuse?: import("./abuse.ts").AbuseStore;
  /** Claim guards and the per-network circuit breaker (adIntegrity.ts). */
  adIntegrity?: import("./adIntegrity.ts").AdIntegrityStore;
  /** The administrator's ad safety switches (adSafety.ts). Absent: the defaults. */
  adSafety?: import("./adSafety.ts").AdSafetyStore;
  /** Impression uuids the Imprezia relay relayed, the proof a card claim is checked against (adTraffic.ts). */
  cardProofs?: import("./adTraffic.ts").CardProofStore;
  /** Signals card claims showed, for Admin > Ad safety (adTraffic.ts). */
  trafficSignals?: import("./adTraffic.ts").TrafficSignalStore;
  /** Where in the desktop app placed cards were shown, for Admin > Ad safety (adPlaces.ts). */
  adPlaceViews?: import("./adPlaces.ts").AdPlaceViewStore;
  /** Advertiser API keys, tracked clicks and conversions (advertiserApiStore.ts). Absent: the API answers 503. */
  advertiserApi?: import("./advertiserApiStore.ts").AdvertiserApiStore<CampaignRecord>;
  /** Advertisers' changes and the rows their funnel is read from (advertiserBehaviour.ts). */
  advertiserBehaviour?: import("./advertiserBehaviour.ts").AdvertiserBehaviourStore;
  /** Real-time ad delivery diagnostics and Advertiser API health (adHealth.ts). */
  adHealth?: import("./adHealth.ts").AdHealthStore;
  /** Earnings held while an ad partner reviews them (adSafety.ts). Absent: nothing is held here. */
  earningHolds?: import("./adSafety.ts").EarningHoldStore;
  /** The first-deposit match settings (advertiserOffer.ts). Absent: the offer is off. */
  advertiserOffer?: import("./advertiserOffer.ts").AdvertiserOfferStore;
  /** The home page's lead button (siteHome.ts). Absent: the live page, browser first. */
  siteHome?: import("./siteHome.ts").SiteHomeStore;
  /** Self-service account deletion (accountDeletion.ts). Absent: the route answers 503 and deletes nothing. */
  accountDeletion?: import("./accountDeletionTypes.ts").AccountDeletionStore;
  /**
   * Anonymous lifetime totals, plus accounts created in the seven days before `now`.
   * Excludes zero-cost test receipts; counts active users only; no account data.
   */
  publicStats(now: number): Promise<{ impressions: number; clicks: number; activeCampaigns: number; developers: number; developersThisWeek: number }>;
  /** Combined lifetime activity for the landing-page counter; separate from billed ad statistics. */
  liveImpressions(): Promise<number>;
  /** Active users, sign-ups and ads shown, in rolling windows ending at `now`. Admin only. */
  growthStats(now: number): Promise<GrowthStats>;
  growthDayBaseline?(at: number): Promise<GrowthDayBaseline>;
  getUser(uid: string): Promise<UserRecord | null>;
  putUser(user: UserRecord): Promise<void>;

  putAdvertiser(advertiser: AdvertiserRecord): Promise<void>;
  getAdvertiser(advertiserId: string): Promise<AdvertiserRecord | null>;
  advertiserForOwner(uid: string): Promise<AdvertiserRecord | null>;

  putCampaign(campaign: CampaignRecord): Promise<void>;
  getCampaign(campaignId: string): Promise<CampaignRecord | null>;
  campaignsForAdvertiser(advertiserId: string): Promise<CampaignRecord[]>;
  activeCampaignsFor(tags: readonly string[]): Promise<CampaignRecord[]>;
  statsForCampaign(campaignId: string): Promise<CampaignStats>;
  /** Atomically changes campaign state and its advertiser's reserved credits. */
  transitionCampaignCommitment(input: {
    advertiserId: string;
    campaignId: string;
    next: "active" | "paused" | "ended";
    spentMicros: bigint;
  }): Promise<CampaignCommitmentResult>;
  /**
   * Atomically moves unspent budget from one of an advertiser's campaigns to another and
   * carries the reservation with it (`planBudgetMove`). The source's spend is read inside
   * the same transaction, so a receipt settling mid-move cannot leave it below its spend.
   */
  moveCampaignBudget(input: {
    advertiserId: string;
    fromCampaignId: string;
    toCampaignId: string;
    amountMicros: bigint;
    maxBudgetMicros: bigint;
  }): Promise<CampaignBudgetMoveResult>;

  /**
   * Creative artwork, addressed by key.
   *
   * Separate from the creative row on purpose - see `assets.ts`. Inlining the bytes there
   * is what made `/v1/serve` miss its own timeout, because the serving path reads that row
   * and does not need the picture.
   */
  putAsset(key: string, asset: AssetRecord): Promise<void>;
  getAsset(key: string): Promise<AssetRecord | null>;

  putCreative(creative: CreativeRecord): Promise<void>;
  getCreative(creativeId: string): Promise<CreativeRecord | null>;
  /** Approved only - this is the serving path. */
  creativesForCampaign(campaignId: string): Promise<CreativeRecord[]>;
  /** Every status, for the advertiser's own view of what they submitted. */
  allCreativesForCampaign(campaignId: string): Promise<CreativeRecord[]>;

  recordServe(serve: ServeRecord): Promise<void>;
  /** Most recent delivery with expiry after `at`, optionally issued by `servedBy`. */
  findServe(uid: string, creativeId: string, at: number, servedBy?: number): Promise<ServeRecord | null>;
  marketPriceHistory(since: number): Promise<MarketPricePoint[]>;

  /** True when created, false when the id already existed. This is the idempotency gate. */
  createReceiptIfAbsent(receipt: ReceiptRecord): Promise<boolean>;
  /** Atomically creates receipt, earning, balance update, and advertiser spend. */
  settleReceipt(settlement: ReceiptSettlement): Promise<boolean>;

  /** Per-campaign, per-day rollup for one advertiser, from `since` (ms) to now. */
  seriesForAdvertiser(advertiserId: string, since: number): Promise<SeriesPoint[]>;

  /** Adds one flush's deltas to its day. Concurrent flushes must both count. */
  addActivity(delta: ActivityDelta): Promise<void>;
  /** Newest day first, from `sinceDay` ('YYYY-MM-DD') inclusive. */
  activityForUser(uid: string, sinceDay: string): Promise<ActivityDay[]>;

  /**
   * Keeps the first and last time each named milestone happened, and how often. Concurrent
   * flushes must both count, and an earlier `at` arriving late still becomes the first.
   */
  recordMilestones(uid: string, items: readonly { name: string; at: number }[]): Promise<void>;

  /** Appends and updates the derived balance atomically. Throws if the entry id exists. */
  appendEntryAndUpdateBalance(entry: LedgerEntry): Promise<void>;
  getBalance(uid: string): Promise<Balance>;
  listEntries(uid: string, page: Page): Promise<EntryPage>;

  addSpend(campaignId: string, micros: bigint): Promise<void>;
  getSpend(campaignId: string): Promise<bigint>;

  /** Increments this UID's counter for the window and returns the new count. */
  bumpRequestCount(uid: string, windowStart: number): Promise<number>;

  createCreditOrder(order: CreditOrderRecord): Promise<void>;
  getCreditOrder(orderId: string): Promise<CreditOrderRecord | null>;
  putCreditOrder(order: CreditOrderRecord): Promise<void>;
  listCreditOrders(advertiserId: string): Promise<CreditOrderRecord[]>;
  /** Applies provider idempotency, order validation, credit movement, and suspension atomically. */
  applyCreditEvent(
    event: Exclude<import("./providerEvents.ts").NormalizedProviderEvent, { type: "subscription" }>,
  ): Promise<CreditEventResult>;

  createReport(report: ReportRecord): Promise<void>;
  listReports(page: Page): Promise<ReportPage>;
  getReport(reportId: string): Promise<ReportRecord | null>;
  /** False when there is no such report. Triage, so a queue can be worked through. */
  setReportStatus(reportId: string, status: ReportRecord["status"]): Promise<boolean>;
  /** False when there was nothing to delete. The one record here that is really removed. */
  deleteReport(reportId: string): Promise<boolean>;

  getPayoutProfile(uid: string): Promise<PayoutProfileRecord | null>;
  putPayoutProfile(profile: PayoutProfileRecord): Promise<void>;

  getPayoutCorridor(country: string, currency: string): Promise<PayoutCorridorRecord | null>;
  putPayoutCorridor(corridor: PayoutCorridorRecord): Promise<void>;
  listPayoutCorridors(enabledOnly: boolean): Promise<PayoutCorridorRecord[]>;

  createWithdrawal(withdrawal: WithdrawalRecord): Promise<void>;
  /** Atomically creates a request and reserves its balance, refusing races. */
  reserveWithdrawal(
    withdrawal: WithdrawalRecord,
    entry: import("./ledger.ts").LedgerEntry,
  ): Promise<"created" | "in-flight" | "insufficient-funds">;
  /**
   * Moves earnings into the AI credit wallet in one transaction: the ledger entry, the
   * earnings balance, the credit balance, the credit ledger and the audit row all land
   * together or not at all. Idempotent on (uid, requestId). Absent on legacy adapters,
   * where the route answers 503 rather than half-supporting money movement.
   */
  convertEarningsToCredits?(
    input: import("./earningsConversion.ts").EarningsConversionInput,
  ): Promise<import("./earningsConversion.ts").EarningsConversionOutcome>;
  /** Earnings this account has converted since `dayStart`, for the daily cap. */
  earningsConvertedSince?(uid: string, dayStart: number): Promise<bigint>;
  /** Atomically moves a request from one state and applies its optional ledger entry. */
  transitionWithdrawal(input: {
    withdrawalId: string;
    expectedStatuses: WithdrawalStatus[];
    status: WithdrawalStatus;
    decidedAt: number;
    decidedBy: string | null;
    providerRef: string | null;
    note: string | null;
    evidence?: PaidEvidence | null;
    entry?: import("./ledger.ts").LedgerEntry;
  }): Promise<boolean>;
  getWithdrawal(withdrawalId: string): Promise<WithdrawalRecord | null>;
  putWithdrawal(withdrawal: WithdrawalRecord): Promise<void>;
  /** Newest first. The user's own history, and the source of the pending check. */
  withdrawalsForUser(uid: string): Promise<WithdrawalRecord[]>;
  /** Every user's, newest first. `status` null means all of them. */
  listWithdrawals(status: WithdrawalStatus | null, page: Page): Promise<WithdrawalPage>;

  /** Totals for all matching records, independent of list pagination. */
  adminOverview(): Promise<AdminOverview>;
  listUsers(page: Page): Promise<UserPage>;
  listAdvertisers(): Promise<AdvertiserRecord[]>;

  putNotice(notice: NoticeRecord): Promise<void>;
  getNotice(noticeId: string): Promise<NoticeRecord | null>;
  /** Active only when `activeOnly`; the admin view wants retracted ones too. */
  listNotices(options: { activeOnly: boolean }): Promise<NoticeRecord[]>;

  /** Incidents for the public status page, newest first. */
  listStatusIncidents(): Promise<StatusIncidentRecord[]>;
  /** Every update for every incident, so the page and the panel can group in one pass. */
  listStatusIncidentUpdates(): Promise<StatusIncidentUpdateRecord[]>;
  getStatusIncident(incidentId: string): Promise<StatusIncidentRecord | null>;
  /** Opens the incident and its first update together; a half-written incident must not exist. */
  createStatusIncident(
    incident: StatusIncidentRecord,
    firstUpdate: StatusIncidentUpdateRecord,
  ): Promise<void>;
  /** True when the incident existed and was moved. Also clears `resolvedAt` on a reopen. */
  addStatusIncidentUpdate(
    incidentId: string,
    update: StatusIncidentUpdateRecord,
  ): Promise<boolean>;
  creativesByStatus(status: CreativeRecord["status"]): Promise<CreativeRecord[]>;

  putPost(post: PostRecord): Promise<void>;
  getPost(slug: string): Promise<PostRecord | null>;
  listPosts(options: { publishedOnly: boolean }): Promise<PostRecord[]>;

  putRelease(release: ReleaseRecord): Promise<void>;
  getRelease(version: string): Promise<ReleaseRecord | null>;
  /** Newest first. Published only when `publishedOnly`; the admin view wants drafts too. */
  listReleases(options: { publishedOnly: boolean }): Promise<ReleaseRecord[]>;

  /** Queues one creative to be served to this uid on their next request, ignoring targeting. */
  setTestServe(uid: string, creativeId: string): Promise<void>;
  /** Returns and clears any queued test serve. Single-use, so a test cannot repeat forever. */
  takeTestServe(uid: string): Promise<string | null>;

  getConfig(): Promise<ServingConfig>;
  putConfig(config: ServingConfig): Promise<void>;

  /** Adds one editor's batch of finished turns to that day's per-model counts. */
  recordModelOutcomes(day: string, items: readonly import("./modelOutcomes.ts").ModelOutcomeItem[]): Promise<void>;
  /** Every day's per-model counts from `day` (YYYY-MM-DD, inclusive) on. */
  modelOutcomesSince(day: string): Promise<import("./modelOutcomes.ts").ModelOutcomeRow[]>;
  modelStatusBuckets?(from: number, to: number): Promise<import("./statusTelemetry.ts").StatusBucketRow[]>;

  /** The admin panel's curation of the model list; null until it is first saved. */
  getModelCatalog(): Promise<ModelCatalogRecord | null>;
  putModelCatalog(record: ModelCatalogRecord): Promise<void>;

  /* ── Referrals (see `referrals.ts`) ─────────────────────────────────── */

  /** The programme's terms. The defaults until an admin first saves them. */
  getReferralConfig(): Promise<ReferralConfig>;
  putReferralConfig(config: ReferralConfig): Promise<void>;
  getRefCode(code: string): Promise<RefCodeRecord | null>;
  refCodeForOwner(uid: string): Promise<RefCodeRecord | null>;
  /** False when the code exists, or this owner already has one. Two racing requests get one code. */
  createRefCode(record: RefCodeRecord): Promise<boolean>;
  /** The updated code, or null when there is no such code. */
  updateRefCode(code: string, patch: { label?: string; active?: boolean; showName?: boolean }): Promise<RefCodeRecord | null>;
  /** Codes with no owner, newest first. */
  listCampaignCodes(): Promise<RefCodeRecord[]>;
  getAttribution(kind: AttributionKind, subjectId: string): Promise<AttributionRecord | null>;
  /** True when written; false when the subject already had one. The first claim wins. */
  createAttribution(record: AttributionRecord): Promise<boolean>;
  /**
   * Pays one UTC day of invites: a `referral` ledger entry per referrer, its share rows, and
   * the balance, together. Running a day again pays nobody twice.
   */
  settleReferrals(day: string, now: number): Promise<{ referrers: number; micros: bigint }>;
  referralSummary(uid: string, now: number): Promise<import("./referralTypes.ts").ReferrerSummary>;
  /** Every attribution made since `since`, and every unclaimed account made since then. */
  referralSourceFacts(since: number): Promise<SourceFact[]>;
  /** Admin: who invited this account, and whom it invited, newest first. */
  referralsForUser(uid: string): Promise<{ invitedBy: AttributionRecord | null; invited: AttributionRecord[] }>;

  writeAudit(record: AuditRecord): Promise<void>;
  listAudit(): Promise<AuditRecord[]>;

  /** Is this address an administrator? Called on every request, so it must be one lookup. */
  isAdmin(email: string): Promise<boolean>;
  listAdmins(): Promise<AdminRecord[]>;
  /** True when added, false when the address was already an admin. */
  addAdmin(record: AdminRecord): Promise<boolean>;
  /** True when removed, false when the address was not an admin. */
  removeAdmin(email: string): Promise<boolean>;
  /** Used to refuse the removal that would leave nobody able to administer anything. */
  countAdmins(): Promise<number>;
}
