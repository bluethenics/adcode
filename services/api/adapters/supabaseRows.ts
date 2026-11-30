/**
 * The translation layer between Postgres rows and domain records.
 *
 * Split out of `supabaseStore.ts` on purpose: a bug in an adapter is nearly always a
 * translation bug, and translation is the one part that can be tested exhaustively with
 * no database, no network and no dependency installed. `supabaseStore.ts` is then just
 * queries, which the conformance suite covers.
 *
 * **Why every money column arrives as a string.** Postgres holds micros as `bigint`.
 * PostgREST serialises that into JSON as a bare number, and `JSON.parse` turns anything
 * above 2^53 into the nearest representable double - silently, with no error. 2^53 micros
 * is about nine billion units of currency, which is the kind of "that will never happen"
 * that eventually happens to a running total. So every `*_micros` column is selected with
 * an explicit `::text` cast (see the `*_COLS` constants) and parsed with `BigInt` here.
 *
 * Epoch-millisecond columns are also `bigint` in Postgres but are deliberately *not*
 * cast: they sit around 1.8e12, an order of magnitude below the danger line, and reading
 * them as numbers keeps them the `number` the domain model uses.
 */
import type { LedgerEntry } from "../src/ledger.ts";
import type { ReferrerSummary } from "../src/referrals.ts";
import type {
  ActivityDay,
  AttributionRecord,
  RefCodeRecord,
  ReferralConfig,
  SourceFact,
  AdvertiserRecord,
  AdminRecord,
  AuditRecord,
  CampaignRecord,
  CreativeRecord,
  CreditOrderRecord,
  NoticeRecord,
  PayoutDestination,
  PayoutProfileRecord,
  PostRecord,
  ReceiptRecord,
  ReleaseRecord,
  ReportRecord,
  ServeRecord,
  ServingConfig,
  UserRecord,
  WithdrawalRecord,
} from "../src/store.ts";
import type { StatusIncidentRecord, StatusImpact, StatusIncidentUpdateRecord, StatusState } from "../src/status.ts";

/**
 * Parse a money column.
 *
 * Accepts the string the `::text` cast produces. A number is accepted too, because a
 * missed cast should fail loudly at the first value that cannot be represented rather
 * than quietly returning a wrong balance - `BigInt(1.5)` throws, and an integer-valued
 * double converts exactly.
 */
export function toMicros(value: string | number | null | undefined): bigint {
  if (value === null || value === undefined) return 0n;
  return BigInt(value);
}

/** Money goes back as a string; PostgREST accepts it for a `bigint` column. */
export function fromMicros(value: bigint): string {
  return value.toString();
}

// ---------------------------------------------------------------------------
// Row shapes, exactly as PostgREST returns them under the `*_COLS` selections.
// ---------------------------------------------------------------------------

export interface UserRow {
  uid: string;
  status: string;
  created_at: number;
  linked_at: number | null;
  // Null for every anonymous account, which is most of them - see the migration.
  email: string | null;
  display_name: string | null;
  photo_url: string | null;
  email_verified: boolean | null;
}

export interface AdvertiserRow {
  advertiser_id: string;
  name: string;
  owner_uids: string[];
  status: string;
  funded_micros: string;
  reserved_micros: string;
  created_at: number;
}

export interface CampaignRow {
  campaign_id: string;
  advertiser_id: string;
  name: string;
  created_at: number;
  cpm_micros: string;
  budget_micros: string;
  target_tags: string[];
  status: string;
}

export interface CreativeRow {
  creative_id: string;
  campaign_id: string;
  advertiser: string;
  headline: string;
  body: string | null;
  click_url: string;
  logo_light: string;
  logo_dark: string;
  status: string;
}

export interface ServeRow {
  serve_id: string;
  uid: string;
  creative_id: string;
  campaign_id: string;
  served_at: number;
  expires_at: number;
  max_bid_cpm_micros: string;
  clearing_cpm_micros: string;
  cost_micros: string;
  test: boolean;
}

export interface ReceiptRow {
  receipt_id: string;
  uid: string;
  creative_id: string;
  campaign_id: string;
  outcome: string;
  credited_micros: string;
  cost_micros: string;
  created_at: number;
}

export interface ActivityRow {
  uid: string;
  day: string;
  manual_chars: string;
  agent_chars: string;
  accepted_edits: number;
  rejected_edits: number;
  files_touched: number;
  active_ms: string;
  sessions: number;
  updated_at: number;
}

export interface LedgerRow {
  entry_id: string;
  uid: string;
  kind: string;
  micros: string;
  ref_id: string | null;
  created_at: number;
  description: string;
  reason: string | null;
  admin_uid: string | null;
  provider_ref: string | null;
  currency: string | null;
}

export interface BalanceRow {
  uid: string;
  available_micros: string;
  lifetime_micros: string;
  pending_withdrawal_micros: string;
}

export interface CreditOrderRow {
  order_id: string;
  advertiser_id: string;
  amount_micros: string;
  currency: string;
  billing_country: string;
  customer_email: string;
  status: string;
  provider_session_id: string | null;
  checkout_url: string | null;
  provider_payment_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface ReportRow {
  report_id: string;
  uid: string;
  kind: string;
  title: string;
  body: string;
  app_version: string;
  platform: string;
  status: string;
  created_at: number;
}

export interface NoticeRow {
  notice_id: string;
  severity: string;
  title: string;
  body: string;
  image_url: string | null;
  image_alt: string;
  buttons: { label: string; url: string }[] | null;
  active: boolean;
  author_uid: string;
  created_at: number;
}

export interface StatusIncidentRow {
  incident_id: string;
  title: string;
  impact: string;
  status: string;
  author_uid: string;
  created_at: number;
  updated_at: number;
  resolved_at: number | null;
}

export interface StatusIncidentUpdateRow {
  update_id: string;
  incident_id: string;
  status: string;
  body: string;
  author_uid: string;
  created_at: number;
}

export interface PostRow {
  slug: string;
  title: string;
  description: string;
  body: string;
  status: string;
  surface: string;
  section: string;
  order_index: number;
  related: string[];
  author_uid: string;
  published_at: number | null;
  updated_at: number;
}

export interface ReleaseRow {
  version: string;
  title: string;
  body: string;
  highlights: string[];
  announce: boolean;
  critical: boolean;
  status: string;
  authored_by: string;
  author_uid: string;
  published_at: number | null;
  updated_at: number;
}

export interface ConfigRow {
  kill_switch: boolean;
  min_interval_ms: number | null;
  daily_cap: number | null;
  default_cpm_micros: string;
  floor_cpm_micros: string;
  auction_increment_cpm_micros: string;
  rev_share_percent: string;
  spend_shard_count: number;
  serve_ttl_ms: number;
  rate_window_ms: number;
  requests_per_window: number;
}

export interface AuditRow {
  admin_uid: string;
  action: string;
  subject_uid: string;
  at: number;
}

// ---------------------------------------------------------------------------
// Column selections.
//
// Written out rather than using `*` for one reason that matters: the `::text` casts on
// the money columns. A `select("*")` would return those as JSON numbers and lose
// precision. Listing the columns also means a schema change surfaces as a missing field
// here rather than as an undefined deep inside a handler.
// ---------------------------------------------------------------------------

export const USER_COLS =
  "uid,status,created_at,linked_at,email,display_name,photo_url,email_verified";
export const ADVERTISER_COLS =
  "advertiser_id,name,owner_uids,status,funded_micros::text,reserved_micros::text,created_at";
export const CAMPAIGN_COLS =
  "campaign_id,advertiser_id,name,created_at,cpm_micros::text,budget_micros::text,target_tags,status";
export const CREATIVE_COLS =
  "creative_id,campaign_id,advertiser,headline,body,click_url,logo_light,logo_dark,status";
export const SERVE_COLS =
  "serve_id,uid,creative_id,campaign_id,served_at,expires_at,max_bid_cpm_micros::text,clearing_cpm_micros::text,cost_micros::text,test";
export const LEDGER_COLS =
  "entry_id,uid,kind,micros::text,ref_id,created_at,description,reason,admin_uid,provider_ref,currency";
export const BALANCE_COLS =
  "uid,available_micros::text,lifetime_micros::text,pending_withdrawal_micros::text";
export const CREDIT_ORDER_COLS =
  "order_id,advertiser_id,amount_micros::text,currency,billing_country,customer_email,status,provider_session_id,checkout_url,provider_payment_id,created_at,updated_at";
export const REPORT_COLS =
  "report_id,uid,kind,title,body,app_version,platform,status,created_at";
export const NOTICE_COLS = "notice_id,severity,title,body,image_url,image_alt,buttons,active,author_uid,created_at";
export const STATUS_INCIDENT_COLS = "incident_id,title,impact,status,author_uid,created_at,updated_at,resolved_at";
export const STATUS_INCIDENT_UPDATE_COLS = "update_id,incident_id,status,body,author_uid,created_at";
export const POST_COLS =
  "slug,title,description,body,status,surface,section,order_index,related,author_uid,published_at,updated_at";
export const RELEASE_COLS =
  "version,title,body,highlights,announce,critical,status,authored_by,author_uid,published_at,updated_at";
export const CONFIG_COLS =
  "kill_switch,min_interval_ms,daily_cap,default_cpm_micros::text,floor_cpm_micros::text,auction_increment_cpm_micros::text,rev_share_percent::text,spend_shard_count,serve_ttl_ms,rate_window_ms,requests_per_window";
export const AUDIT_COLS = "admin_uid,action,subject_uid,at";

export const ADMIN_COLS = "email,added_by,added_at";
export const ACTIVITY_COLS =
  "uid,day,manual_chars::text,agent_chars::text,accepted_edits,rejected_edits,files_touched,active_ms::text,sessions,updated_at";

// ---------------------------------------------------------------------------
// Row to record.
//
// `exactOptionalPropertyTypes` is on in this repo, so an optional field cannot be set to
// `undefined` - it has to be absent. That is why these use a conditional spread rather
// than the shorter `linkedAt: row.linked_at ?? undefined`, which does not compile.
// ---------------------------------------------------------------------------

export function toUser(row: UserRow): UserRecord {
  return {
    uid: row.uid,
    status: row.status === "banned" ? "banned" : row.status === "deleted" ? "deleted" : "active",
    createdAt: row.created_at,
    ...(row.linked_at !== null ? { linkedAt: row.linked_at } : {}),
    // Absent rather than null: `exactOptionalPropertyTypes` is on, and "never been told"
    // has to stay distinguishable from "told us nothing".
    ...(row.email !== null ? { email: row.email } : {}),
    ...(row.display_name !== null ? { displayName: row.display_name } : {}),
    ...(row.photo_url !== null ? { photoUrl: row.photo_url } : {}),
    // Not absent-when-null like the others: an unverified address and an address we
    // were never told about are the same fact for the only question this answers.
    emailVerified: row.email_verified === true,
  };
}

export function fromUser(user: UserRecord): UserRow {
  return {
    uid: user.uid,
    status: user.status,
    created_at: user.createdAt,
    linked_at: user.linkedAt ?? null,
    email: user.email ?? null,
    display_name: user.displayName ?? null,
    photo_url: user.photoUrl ?? null,
    email_verified: user.emailVerified ?? false,
  };
}

export function toAdvertiser(row: AdvertiserRow): AdvertiserRecord {
  return {
    advertiserId: row.advertiser_id,
    name: row.name,
    ownerUids: row.owner_uids,
    status: row.status === "suspended" ? "suspended" : "active",
    fundedMicros: toMicros(row.funded_micros),
    reservedMicros: toMicros(row.reserved_micros),
    createdAt: row.created_at,
  };
}

export function fromAdvertiser(a: AdvertiserRecord): AdvertiserRow {
  return {
    advertiser_id: a.advertiserId,
    name: a.name,
    owner_uids: a.ownerUids,
    status: a.status,
    funded_micros: fromMicros(a.fundedMicros),
    reserved_micros: fromMicros(a.reservedMicros),
    created_at: a.createdAt,
  };
}

const CAMPAIGN_STATUSES = new Set(["active", "paused", "ended"]);

export function toCampaign(row: CampaignRow): CampaignRecord {
  return {
    campaignId: row.campaign_id,
    advertiserId: row.advertiser_id,
    name: row.name,
    createdAt: row.created_at,
    cpmMicros: toMicros(row.cpm_micros),
    budgetMicros: toMicros(row.budget_micros),
    targetTags: row.target_tags,
    status: CAMPAIGN_STATUSES.has(row.status)
      ? (row.status as CampaignRecord["status"])
      : "ended",
  };
}

export function fromCampaign(c: CampaignRecord): CampaignRow {
  return {
    campaign_id: c.campaignId,
    advertiser_id: c.advertiserId,
    name: c.name,
    created_at: c.createdAt,
    cpm_micros: fromMicros(c.cpmMicros),
    budget_micros: fromMicros(c.budgetMicros),
    target_tags: c.targetTags,
    status: c.status,
  };
}

const CREATIVE_STATUSES = new Set(["approved", "pending", "rejected"]);

export function toCreative(row: CreativeRow): CreativeRecord {
  return {
    creativeId: row.creative_id,
    campaignId: row.campaign_id,
    advertiser: row.advertiser,
    headline: row.headline,
    body: row.body,
    clickUrl: row.click_url,
    logoLight: row.logo_light,
    logoDark: row.logo_dark,
    status: CREATIVE_STATUSES.has(row.status)
      ? (row.status as CreativeRecord["status"])
      : "pending",
  };
}

export function fromCreative(c: CreativeRecord): CreativeRow {
  return {
    creative_id: c.creativeId,
    campaign_id: c.campaignId,
    advertiser: c.advertiser,
    headline: c.headline,
    body: c.body,
    click_url: c.clickUrl,
    logo_light: c.logoLight,
    logo_dark: c.logoDark,
    status: c.status,
  };
}

export function toServe(row: ServeRow): ServeRecord {
  return {
    serveId: row.serve_id,
    uid: row.uid,
    creativeId: row.creative_id,
    campaignId: row.campaign_id,
    servedAt: row.served_at,
    expiresAt: row.expires_at,
    maxBidCpmMicros: toMicros(row.max_bid_cpm_micros),
    clearingCpmMicros: toMicros(row.clearing_cpm_micros),
    costMicros: toMicros(row.cost_micros),
    ...(row.test ? { test: true } : {}),
  };
}

export function fromServe(s: ServeRecord): ServeRow {
  return {
    serve_id: s.serveId,
    uid: s.uid,
    creative_id: s.creativeId,
    campaign_id: s.campaignId,
    served_at: s.servedAt,
    expires_at: s.expiresAt,
    max_bid_cpm_micros: fromMicros(s.maxBidCpmMicros),
    clearing_cpm_micros: fromMicros(s.clearingCpmMicros),
    cost_micros: fromMicros(s.costMicros),
    test: s.test === true,
  };
}

export function toReceipt(row: ReceiptRow): ReceiptRecord {
  return {
    receiptId: row.receipt_id,
    uid: row.uid,
    creativeId: row.creative_id,
    campaignId: row.campaign_id,
    outcome: row.outcome,
    creditedMicros: toMicros(row.credited_micros),
    costMicros: toMicros(row.cost_micros),
    createdAt: row.created_at,
  };
}

/**
 * An activity row to a day.
 *
 * The counters are `bigint` columns selected as text, like every other `bigint` here -
 * but unlike money they are small enough to be numbers in the record, because a character
 * count that reached 2^53 would mean nine petabytes of typing. `Number` is applied after
 * the text arrives, so the truncation the text cast exists to prevent cannot happen on
 * the wire either way.
 */
export function toActivity(row: ActivityRow): ActivityDay {
  return {
    day: row.day,
    manualChars: Number(row.manual_chars),
    agentChars: Number(row.agent_chars),
    acceptedEdits: row.accepted_edits,
    rejectedEdits: row.rejected_edits,
    filesTouched: row.files_touched,
    activeMs: Number(row.active_ms),
    sessions: row.sessions,
  };
}

const LEDGER_KINDS = new Set([
  "impression",
  "click",
  "reversal",
  "adjustment",
  "withdrawal_requested",
  "withdrawal_paid",
  "withdrawal_failed",
  "referral",
  "contribution",
  "credit_conversion",
]);

export function toEntry(row: LedgerRow): LedgerEntry {
  return {
    entryId: row.entry_id,
    uid: row.uid,
    kind: LEDGER_KINDS.has(row.kind) ? (row.kind as LedgerEntry["kind"]) : "adjustment",
    micros: toMicros(row.micros),
    refId: row.ref_id,
    createdAt: row.created_at,
    description: row.description,
    ...(row.reason !== null ? { reason: row.reason } : {}),
    ...(row.admin_uid !== null ? { adminUid: row.admin_uid } : {}),
    ...(row.provider_ref !== null ? { providerRef: row.provider_ref } : {}),
    ...(row.currency !== null ? { currency: row.currency } : {}),
  };
}

export function toCreditOrder(row: CreditOrderRow): CreditOrderRecord {
  return {
    orderId: row.order_id,
    advertiserId: row.advertiser_id,
    amountMicros: toMicros(row.amount_micros),
    currency: "USD",
    billingCountry: row.billing_country,
    customerEmail: row.customer_email,
    status: row.status as CreditOrderRecord["status"],
    providerSessionId: row.provider_session_id,
    checkoutUrl: row.checkout_url,
    providerPaymentId: row.provider_payment_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function fromCreditOrder(order: CreditOrderRecord): CreditOrderRow {
  return {
    order_id: order.orderId,
    advertiser_id: order.advertiserId,
    amount_micros: fromMicros(order.amountMicros),
    currency: order.currency,
    billing_country: order.billingCountry,
    customer_email: order.customerEmail,
    status: order.status,
    provider_session_id: order.providerSessionId,
    checkout_url: order.checkoutUrl,
    provider_payment_id: order.providerPaymentId,
    created_at: order.createdAt,
    updated_at: order.updatedAt,
  };
}

const REPORT_STATUSES = new Set(["open", "triaged", "closed"]);

export function toReport(row: ReportRow): ReportRecord {
  return {
    reportId: row.report_id,
    uid: row.uid,
    kind: row.kind,
    title: row.title,
    body: row.body,
    appVersion: row.app_version,
    platform: row.platform,
    status: REPORT_STATUSES.has(row.status)
      ? (row.status as ReportRecord["status"])
      : "open",
    createdAt: row.created_at,
  };
}

export function fromReport(r: ReportRecord): ReportRow {
  return {
    report_id: r.reportId,
    uid: r.uid,
    kind: r.kind,
    title: r.title,
    body: r.body,
    app_version: r.appVersion,
    platform: r.platform,
    status: r.status,
    created_at: r.createdAt,
  };
}

export function toNotice(row: NoticeRow): NoticeRecord {
  return {
    noticeId: row.notice_id,
    severity: row.severity === "warning" ? "warning" : "info",
    title: row.title,
    body: row.body,
    ...(row.image_url ? { imageUrl: row.image_url } : {}),
    ...(row.image_url && row.image_alt ? { imageAlt: row.image_alt } : {}),
    ...(Array.isArray(row.buttons) && row.buttons.length > 0 ? { buttons: row.buttons.map((button) => ({ label: button.label, url: button.url })) } : {}),
    active: row.active,
    authorUid: row.author_uid,
    createdAt: row.created_at,
  };
}

export function fromNotice(n: NoticeRecord): NoticeRow {
  return {
    notice_id: n.noticeId,
    severity: n.severity,
    title: n.title,
    body: n.body,
    image_url: n.imageUrl ?? null,
    image_alt: n.imageAlt ?? "",
    buttons: n.buttons ?? [],
    active: n.active,
    author_uid: n.authorUid,
    created_at: n.createdAt,
  };
}

/*
 * Stored values are read back through a set rather than trusted. The table's own check
 * constraints make an unknown value impossible; the coercions exist so a row written by
 * some future migration reaches the page as something it can colour rather than as `true`
 * cast to a union type.
 */
const STATUS_IMPACTS: ReadonlySet<string> = new Set(["none", "minor", "major", "critical", "maintenance"]);
const STATUS_STATES: ReadonlySet<string> = new Set(["investigating", "identified", "monitoring", "resolved"]);

export function toStatusIncident(row: StatusIncidentRow): StatusIncidentRecord {
  return {
    incidentId: row.incident_id,
    title: row.title,
    impact: STATUS_IMPACTS.has(row.impact) ? (row.impact as StatusImpact) : "none",
    status: STATUS_STATES.has(row.status) ? (row.status as StatusState) : "investigating",
    authorUid: row.author_uid,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  };
}

export function toStatusIncidentUpdate(row: StatusIncidentUpdateRow): StatusIncidentUpdateRecord {
  return {
    updateId: row.update_id,
    incidentId: row.incident_id,
    status: STATUS_STATES.has(row.status) ? (row.status as StatusState) : "investigating",
    body: row.body,
    authorUid: row.author_uid,
    createdAt: row.created_at,
  };
}

const SURFACES = new Set(["blog", "docs", "both"]);

export function toPost(row: PostRow): PostRecord {
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    body: row.body,
    status: row.status === "published" ? "published" : "draft",
    surface: SURFACES.has(row.surface) ? (row.surface as PostRecord["surface"]) : "blog",
    section: row.section,
    order: row.order_index,
    related: row.related,
    authorUid: row.author_uid,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

export function fromPost(p: PostRecord): PostRow {
  return {
    slug: p.slug,
    title: p.title,
    description: p.description,
    body: p.body,
    status: p.status,
    surface: p.surface,
    section: p.section,
    order_index: p.order,
    related: p.related,
    author_uid: p.authorUid,
    published_at: p.publishedAt,
    updated_at: p.updatedAt,
  };
}

export function toRelease(row: ReleaseRow): ReleaseRecord {
  return {
    version: row.version,
    title: row.title,
    body: row.body,
    highlights: row.highlights,
    announce: row.announce,
    critical: row.critical,
    status: row.status === "published" ? "published" : "draft",
    authoredBy: row.authored_by === "agent" ? "agent" : "human",
    authorUid: row.author_uid,
    publishedAt: row.published_at,
    updatedAt: row.updated_at,
  };
}

export function fromRelease(r: ReleaseRecord): ReleaseRow {
  return {
    version: r.version,
    title: r.title,
    body: r.body,
    highlights: r.highlights,
    announce: r.announce,
    critical: r.critical,
    status: r.status,
    authored_by: r.authoredBy,
    author_uid: r.authorUid,
    published_at: r.publishedAt,
    updated_at: r.updatedAt,
  };
}

export function toConfig(row: ConfigRow): ServingConfig {
  return {
    killSwitch: row.kill_switch,
    caps: {
      ...(row.min_interval_ms !== null ? { minIntervalMs: row.min_interval_ms } : {}),
      ...(row.daily_cap !== null ? { dailyCap: row.daily_cap } : {}),
    },
    defaultCpmMicros: toMicros(row.default_cpm_micros),
    floorCpmMicros: toMicros(row.floor_cpm_micros),
    auctionIncrementCpmMicros: toMicros(row.auction_increment_cpm_micros),
    revSharePercent: toMicros(row.rev_share_percent),
    spendShardCount: row.spend_shard_count,
    serveTtlMs: row.serve_ttl_ms,
    rateWindowMs: row.rate_window_ms,
    requestsPerWindow: row.requests_per_window,
  };
}

export function fromConfig(config: ServingConfig): ConfigRow & { id: number } {
  return {
    id: 1,
    kill_switch: config.killSwitch,
    min_interval_ms: config.caps.minIntervalMs ?? null,
    daily_cap: config.caps.dailyCap ?? null,
    default_cpm_micros: fromMicros(config.defaultCpmMicros),
    floor_cpm_micros: fromMicros(config.floorCpmMicros),
    auction_increment_cpm_micros: fromMicros(config.auctionIncrementCpmMicros),
    rev_share_percent: fromMicros(config.revSharePercent),
    spend_shard_count: config.spendShardCount,
    serve_ttl_ms: config.serveTtlMs,
    rate_window_ms: config.rateWindowMs,
    requests_per_window: config.requestsPerWindow,
  };
}

export function toAudit(row: AuditRow): AuditRecord {
  return {
    adminUid: row.admin_uid,
    action: row.action,
    subjectUid: row.subject_uid,
    at: row.at,
  };
}

export function fromAudit(a: AuditRecord): AuditRow {
  return {
    admin_uid: a.adminUid,
    action: a.action,
    subject_uid: a.subjectUid,
    at: a.at,
  };
}

export interface AdminRow {
  email: string;
  added_by: string;
  added_at: number;
}

export function toAdmin(row: AdminRow): AdminRecord {
  return {
    email: row.email,
    addedBy: row.added_by,
    addedAt: row.added_at,
  };
}

export function fromAdmin(a: AdminRecord): AdminRow {
  return {
    // Lowercased on the way in as well as on the way out. The column has a check
    // constraint saying the same thing, so a miss here is a write error, not a silent
    // row nothing will ever match.
    email: a.email.toLowerCase(),
    added_by: a.addedBy,
    added_at: a.addedAt,
  };
}

// ---------------------------------------------------------------------------
// Payouts
// ---------------------------------------------------------------------------

export interface PayoutProfileRow {
  uid: string;
  method: string;
  legal_name: string;
  country: string;
  currency: string;
  email: string | null;
  bank_details: string | null;
  destination_version?: number | null;
  destination_nonce?: string | null;
  destination_ciphertext?: string | null;
  destination_tag?: string | null;
  destination_mask?: string | null;
  destination_key_id?: string | null;
  /** Null on a profile saved before the 18+ confirmation existed. See `withdrawals.ts`. */
  adult_confirmed_at?: number | null;
  updated_at: number;
}

export interface WithdrawalRow {
  withdrawal_id: string;
  uid: string;
  amount_micros: string;
  status: string;
  method: string;
  legal_name: string;
  country: string;
  currency: string;
  email: string | null;
  bank_details: string | null;
  destination_version?: number | null;
  destination_nonce?: string | null;
  destination_ciphertext?: string | null;
  destination_tag?: string | null;
  destination_mask?: string | null;
  destination_key_id?: string | null;
  created_at: number;
  decided_at: number | null;
  decided_by: string | null;
  provider_ref: string | null;
  note: string | null;
}

export const PAYOUT_PROFILE_COLS =
  "uid,method,legal_name,country,currency,email,bank_details,destination_version,destination_nonce,destination_ciphertext,destination_tag,destination_mask,destination_key_id,updated_at";

export const WITHDRAWAL_COLS =
  "withdrawal_id,uid,amount_micros::text,status,method,legal_name,country,currency,email,bank_details,destination_version,destination_nonce,destination_ciphertext,destination_tag,destination_mask,destination_key_id,created_at,decided_at,decided_by,provider_ref,note";

/**
 * The destination, as stored on both a profile and a request.
 *
 * A withdrawal row repeats these columns rather than pointing at the profile, because it
 * is a snapshot: editing your payout details must not redirect a transfer somebody is
 * part-way through making. The duplication is the point.
 */
function toDestination(row: {
  method: string;
  legal_name: string;
  country: string;
  currency: string;
  email: string | null;
  bank_details: string | null;
}): PayoutDestination {
  let fields: PayoutDestination["fields"];
  if (row.bank_details !== null && row.bank_details.startsWith("{")) {
    try {
      fields = JSON.parse(row.bank_details) as PayoutDestination["fields"];
    } catch {
      fields = undefined;
    }
  }
  return {
    // Anything unrecognised reads as a bank transfer: that is the shape whose details a
    // human can still act on, whereas an unusable "wise-email" row is a dead end.
    method: row.method === "wise-email" ? "wise-email" : "bank",
    legalName: row.legal_name,
    country: row.country,
    currency: row.currency,
    email: row.email,
    bankDetails: fields === undefined ? row.bank_details : null,
    ...(fields === undefined ? {} : { fields }),
  };
}

export function toPayoutProfile(row: PayoutProfileRow): PayoutProfileRecord {
  return {
    uid: row.uid,
    ...toDestination(row),
    adultConfirmedAt: row.adult_confirmed_at ?? null,
    updatedAt: row.updated_at,
  };
}

export function fromPayoutProfile(profile: PayoutProfileRecord): PayoutProfileRow {
  return {
    uid: profile.uid,
    method: profile.method,
    legal_name: profile.legalName,
    country: profile.country,
    currency: profile.currency,
    email: profile.email,
    bank_details: profile.fields === undefined ? profile.bankDetails : JSON.stringify(profile.fields),
    adult_confirmed_at: profile.adultConfirmedAt,
    destination_version: null,
    destination_nonce: null,
    destination_ciphertext: null,
    destination_tag: null,
    destination_mask: null,
    destination_key_id: null,
    updated_at: profile.updatedAt,
  };
}

const WITHDRAWAL_STATUSES = new Set([
  "requested",
  "approved",
  "paid",
  "rejected",
  "failed",
  "cancelled",
]);

export function toWithdrawal(row: WithdrawalRow): WithdrawalRecord {
  return {
    withdrawalId: row.withdrawal_id,
    uid: row.uid,
    amountMicros: toMicros(row.amount_micros),
    // An unknown status reads as `pending`, which is the state that keeps a human in the
    // loop. Defaulting to `paid` would quietly close a request nobody had acted on.
    status: WITHDRAWAL_STATUSES.has(row.status)
      ? (row.status as WithdrawalRecord["status"])
      : "requested",
    destination: toDestination(row),
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    decidedBy: row.decided_by,
    providerRef: row.provider_ref,
    note: row.note,
  };
}

export function fromWithdrawal(w: WithdrawalRecord): WithdrawalRow {
  return {
    withdrawal_id: w.withdrawalId,
    uid: w.uid,
    amount_micros: fromMicros(w.amountMicros),
    status: w.status,
    method: w.destination.method,
    legal_name: w.destination.legalName,
    country: w.destination.country,
    currency: w.destination.currency,
    email: w.destination.email,
    bank_details:
      w.destination.fields === undefined
        ? w.destination.bankDetails
        : JSON.stringify(w.destination.fields),
    destination_version: null,
    destination_nonce: null,
    destination_ciphertext: null,
    destination_tag: null,
    destination_mask: null,
    created_at: w.createdAt,
    decided_at: w.decidedAt,
    decided_by: w.decidedBy,
    provider_ref: w.providerRef,
    note: w.note,
  };
}

// ---------------------------------------------------------------------------
// Referrals. Their own tables, so none of the column lists above had to change: a deploy
// that runs ahead of `20261007120000_referrals.sql` breaks invites and nothing else.
// ---------------------------------------------------------------------------

export const REFERRAL_CONFIG_COLS = "user_percent::text,advertiser_percent::text,window_days,claim_days,house_advertiser_ids";
export const REF_CODE_COLS = "code,owner_uid,label,active,show_name,created_at";
export const ATTRIBUTION_COLS = "subject_kind,subject_id,code,referrer_uid,how,claimed_at";

export interface ReferralConfigRow {
  user_percent: string;
  advertiser_percent: string;
  window_days: number;
  claim_days: number;
  house_advertiser_ids: string[] | null;
}

export interface RefCodeRow {
  code: string;
  owner_uid: string | null;
  label: string;
  active: boolean;
  show_name: boolean;
  created_at: number;
}

export interface AttributionRow {
  subject_kind: string;
  subject_id: string;
  code: string;
  referrer_uid: string | null;
  how: string;
  claimed_at: number;
}

/** `referral_source_facts`: money as text, so it survives JSON whole. */
export interface SourceFactRow {
  code: string | null;
  subject_kind: string;
  subject_id: string;
  referrer_uid: string | null;
  at: number;
  seen: boolean;
  came_back: boolean;
  gross_micros: string;
  credited_micros: string;
  paid_micros: string;
}

export function toReferralConfig(row: ReferralConfigRow): ReferralConfig {
  return {
    userPercent: toMicros(row.user_percent),
    advertiserPercent: toMicros(row.advertiser_percent),
    windowDays: row.window_days,
    claimDays: row.claim_days,
    houseAdvertiserIds: [...(row.house_advertiser_ids ?? [])],
  };
}

export function fromReferralConfig(config: ReferralConfig): ReferralConfigRow & { id: number } {
  return {
    id: 1,
    user_percent: fromMicros(config.userPercent),
    advertiser_percent: fromMicros(config.advertiserPercent),
    window_days: config.windowDays,
    claim_days: config.claimDays,
    house_advertiser_ids: [...config.houseAdvertiserIds],
  };
}

export function toRefCode(row: RefCodeRow): RefCodeRecord {
  return {
    code: row.code,
    ownerUid: row.owner_uid,
    label: row.label,
    active: row.active,
    showName: row.show_name,
    createdAt: row.created_at,
  };
}

export function fromRefCode(record: RefCodeRecord): RefCodeRow {
  return {
    code: record.code,
    owner_uid: record.ownerUid,
    label: record.label,
    active: record.active,
    show_name: record.showName,
    created_at: record.createdAt,
  };
}

export function toAttribution(row: AttributionRow): AttributionRecord {
  return {
    subjectKind: row.subject_kind === "advertiser" ? "advertiser" : "user",
    subjectId: row.subject_id,
    code: row.code,
    referrerUid: row.referrer_uid,
    how: row.how === "clipboard" || row.how === "web" || row.how === "portal" ? row.how : "paste",
    claimedAt: row.claimed_at,
  };
}

export function fromAttribution(record: AttributionRecord): AttributionRow {
  return {
    subject_kind: record.subjectKind,
    subject_id: record.subjectId,
    code: record.code,
    referrer_uid: record.referrerUid,
    how: record.how,
    claimed_at: record.claimedAt,
  };
}

export function toSourceFact(row: SourceFactRow): SourceFact {
  return {
    code: row.code,
    subjectKind: row.subject_kind === "advertiser" ? "advertiser" : "user",
    subjectId: row.subject_id,
    referrerUid: row.referrer_uid,
    at: Number(row.at),
    seen: row.seen,
    cameBack: row.came_back,
    grossMicros: toMicros(row.gross_micros),
    creditedMicros: toMicros(row.credited_micros),
    paidMicros: toMicros(row.paid_micros),
  };
}

/** `referral_summary` is jsonb: counts as numbers, money as strings. */
export function toReferrerSummary(raw: {
  claimed: number;
  seen: number;
  cameBack: number;
  advertisers: number;
  earnedMicros: string;
  last30Micros: string;
}): ReferrerSummary {
  return {
    claimed: Number(raw.claimed),
    seen: Number(raw.seen),
    cameBack: Number(raw.cameBack),
    advertisers: Number(raw.advertisers),
    earnedMicros: toMicros(raw.earnedMicros),
    last30Micros: toMicros(raw.last30Micros),
  };
}

/**
 * `convert_earnings_to_credits`'s jsonb answer, as the store's outcome.
 *
 * Micros arrive as decimal strings (the SQL casts them), so nothing passes through a JS
 * number. An unknown status throws: guessing what a money rpc meant is worse than failing.
 */
export function conversionOutcomeFromRpc(
  uid: string,
  requestId: string,
  raw: Record<string, unknown> | null,
): import("../src/earningsConversion.ts").EarningsConversionOutcome {
  const micros = (key: string): bigint => {
    const value = raw?.[key];
    if (typeof value !== "string" && typeof value !== "number") throw new Error(`convert_earnings_to_credits: missing ${key}`);
    return BigInt(value);
  };
  switch (raw?.["status"]) {
    case "converted":
    case "replayed":
      return {
        status: raw["status"],
        conversion: {
          requestId,
          uid,
          earningsMicros: micros("earningsMicros"),
          creditMicros: micros("creditMicros"),
          createdAt: Number(raw["createdAt"]),
        },
        availableMicros: micros("availableMicros"),
        creditBalanceMicros: micros("creditBalanceMicros"),
      };
    case "insufficient-funds":
      return { status: "insufficient-funds", availableMicros: micros("availableMicros") };
    case "daily-cap":
      return { status: "daily-cap", convertedTodayMicros: micros("convertedTodayMicros") };
    case "conflict":
      return { status: "conflict" };
    default:
      throw new Error("convert_earnings_to_credits: unexpected answer");
  }
}
