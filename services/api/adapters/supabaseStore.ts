/**
 * The `Store` port against Supabase Postgres.
 *
 * This is the only file in the service that knows Supabase exists. Everything above it is
 * tested against `memoryStore.ts`, so a bug here is a translation or a query bug - and the
 * translation half lives in `supabaseRows.ts`, which is tested on its own with no database
 * at all. What is left here is queries.
 *
 * **Reads go through PostgREST, not a Postgres connection.** The service runs on
 * Cloudflare's runtime, which has no TCP socket a Postgres driver could use. PostgREST is
 * plain HTTPS and works identically in Node for the test suite.
 *
 * **Writes that must be atomic go through a database function.** PostgREST cannot express
 * a transaction, and five operations here are not safe as read-then-write: appending a
 * ledger entry, creating a receipt, recording a funding event, adding spend, and bumping a
 * rate-limit counter. Each is a `.rpc(...)` call into a function defined in
 * `supabase/migrations/20260824000000_init.sql`, whose body is one transaction. The
 * balance *arithmetic* stays in `ledger.ts` - this file computes the deltas with the same
 * `applyEntry` every other caller uses and the function only applies them.
 *
 * **Money is selected as text.** See the header of `supabaseRows.ts`: PostgREST emits
 * `bigint` as a JSON number and `JSON.parse` truncates above 2^53. Every `*_micros` read
 * in this file goes through a `*_COLS` constant that casts it, and there are no ad-hoc
 * `select("*")` calls for exactly that reason.
 */
import { applyEntry, EMPTY_BALANCE, type Balance, type LedgerEntry } from "../src/ledger.ts";
import {
  decryptDestination,
  encryptDestination,
  maskDestination,
  type EncryptedDestination,
} from "../src/payoutCrypto.ts";
import {
  ACTIVITY_COLS,
  ADVERTISER_COLS,
  ADMIN_COLS,
  AUDIT_COLS,
  BALANCE_COLS,
  CAMPAIGN_COLS,
  CONFIG_COLS,
  CREATIVE_COLS,
  CREDIT_ORDER_COLS,
  LEDGER_COLS,
  NOTICE_COLS,
  POST_COLS,
  RELEASE_COLS,
  REPORT_COLS,
  SERVE_COLS,
  STATUS_INCIDENT_COLS,
  STATUS_INCIDENT_UPDATE_COLS,
  USER_COLS,
  fromAdvertiser,
  fromAdmin,
  fromAudit,
  fromCampaign,
  fromConfig,
  fromCreative,
  fromCreditOrder,
  fromMicros,
  conversionOutcomeFromRpc,
  fromNotice,
  fromPost,
  fromRelease,
  fromPayoutProfile,
  fromReport,
  fromServe,
  fromUser,
  toActivity,
  toAdvertiser,
  toAdmin,
  toAudit,
  toCampaign,
  toConfig,
  toCreative,
  toEntry,
  toCreditOrder,
  toMicros,
  toNotice,
  toPost,
  toRelease,
  toPayoutProfile,
  toReport,
  toServe,
  toStatusIncident,
  toStatusIncidentUpdate,
  toUser,
  type ActivityRow,
  type AdvertiserRow,
  type AdminRow,
  type AuditRow,
  type BalanceRow,
  type CampaignRow,
  type ConfigRow,
  type CreativeRow,
  type CreditOrderRow,
  type LedgerRow,
  type NoticeRow,
  type PostRow,
  type ReleaseRow,
  type StatusIncidentRow,
  type StatusIncidentUpdateRow,
  toWithdrawal,
  fromWithdrawal,
  PAYOUT_PROFILE_COLS,
  WITHDRAWAL_COLS,
  type PayoutProfileRow,
  type ReportRow,
  type WithdrawalRow,
  type ServeRow,
  type UserRow,
  ATTRIBUTION_COLS,
  REF_CODE_COLS,
  REFERRAL_CONFIG_COLS,
  fromAttribution,
  fromRefCode,
  fromReferralConfig,
  toAttribution,
  toRefCode,
  toReferralConfig,
  toReferrerSummary,
  toSourceFact,
  type AttributionRow,
  type RefCodeRow,
  type ReferralConfigRow,
  type SourceFactRow,
} from "./supabaseRows.ts";
import { DEFAULT_REFERRAL_CONFIG, type AttributionRecord } from "../src/store.ts";
import { createAdNetworkStore } from "./adNetworkStore.ts";
import { createNetworkClickStore, createNetworkImpressionStore } from "./networkImpressionStore.ts";
import { createCardProofStore, createTrafficSignalStore } from "./adTrafficStore.ts";
import { createAdPlaceViewStore } from "./adPlacesStore.ts";
import { createAdvertiserApiStore } from "./advertiserApiStore.ts";
import { createAdvertiserBehaviourStore } from "./advertiserBehaviourStore.ts";
import { createAdHealthStore } from "./adHealthStore.ts";
import { createEarningReviewStore } from "./earningReviewStore.ts";
import { createAbuseStore } from "./abuseStore.ts";
import { createAdIntegrityStore } from "./adIntegrityStore.ts";
import { createAdSafetyStore, createEarningHoldStore } from "./adSafetyStore.ts";
import { createAdvertiserOfferStore } from "./advertiserOfferStore.ts";
import { createSiteHomeStore } from "./siteHomeStore.ts";
import { createAccountDeletionStore } from "./accountDeletionStore.ts";
import { createTagflowStore } from "./tagflowStore.ts";
import { createAiPlanCache } from "./aiPlanCache.ts";
import { cached, cachedBy, createBreaker } from "./dbGuard.ts";
import type {
  ActivityDay,
  CampaignBudgetMoveRefusal,
  CampaignStats,
  EntryPage,
  GrowthStats,
  SeriesPoint,
  Page,
  ReportPage,
  WithdrawalPage,
  ServingConfig,
  Store,
  PayoutDestination,
  PayoutProfileRecord,
  WithdrawalRecord,
  UserPage,
} from "../src/store.ts";

/**
 * Where creative artwork lives.
 *
 * A private bucket: the bytes are handed out by the service's own `/assets/:key` route, so
 * the client only ever talks to one hostname and the bucket needs no public policy.
 */
const ASSET_BUCKET = "creative-assets";

type SupabaseClient = import("@supabase/supabase-js").SupabaseClient;

/** Postgres' unique_violation. The one error code this adapter reacts to by name. */
const UNIQUE_VIOLATION = "23505";

/**
 * The shape every supabase-js call resolves to.
 *
 * Declared locally rather than imported because the client is deliberately untyped here -
 * there are no generated `Database` types to keep in step with the migration, and a
 * hand-written duplicate of the schema would be a second thing to forget to update.
 */
interface Response {
  data: unknown;
  error: { message: string; code?: string } | null;
}

export interface SupabaseStoreOptions {
  /** `https://<ref>.supabase.co`. Falls back to `SUPABASE_URL`. */
  url?: string;
  /**
   * The service_role key. Falls back to `SUPABASE_SERVICE_ROLE_KEY`.
   *
   * This key bypasses Row Level Security, which is the entire reason the schema has no
   * policies. It must never reach a browser bundle, an artifact, or a log line.
   */
  serviceRoleKey?: string;
  /** For tests: an already-constructed client. */
  client?: SupabaseClient;
  /** Base64-encoded 32-byte AES key. Falls back to `PAYOUT_ENCRYPTION_KEY`. */
  payoutEncryptionKey?: string;
  /**
   * The key being rotated away from, still able to read.
   *
   * Falls back to `PAYOUT_ENCRYPTION_KEY_PREVIOUS`. Records sealed with it stay readable
   * and re-wrap with the current key the next time they are saved.
   */
  payoutEncryptionKeyPrevious?: string;
}

function fail(context: string, error: { message: string }): never {
  throw new Error(`supabase ${context}: ${error.message}`);
}

export function createSupabaseStore(options: SupabaseStoreOptions = {}): Store {
  let client: SupabaseClient | undefined = options.client;

  /** Newest first: the head writes, the rest only read. */
  const payoutKey = (): string[] => {
    const key = options.payoutEncryptionKey ?? process.env["PAYOUT_ENCRYPTION_KEY"];
    if (key === undefined || key === "") {
      throw new Error("PAYOUT_ENCRYPTION_KEY is required for payout data");
    }
    const previous =
      options.payoutEncryptionKeyPrevious ?? process.env["PAYOUT_ENCRYPTION_KEY_PREVIOUS"];
    return previous === undefined || previous === "" ? [key] : [key, previous];
  };

  const encryptedFromRow = (row: {
    destination_version?: number | null;
    destination_nonce?: string | null;
    destination_ciphertext?: string | null;
    destination_tag?: string | null;
    destination_key_id?: string | null;
  }): PayoutDestination | null => {
    payoutKey();
    if (
      row.destination_version !== 1 ||
      typeof row.destination_nonce !== "string" ||
      typeof row.destination_ciphertext !== "string" ||
      typeof row.destination_tag !== "string"
    ) return null;
    const encrypted: EncryptedDestination = {
      version: 1,
      nonce: row.destination_nonce,
      ciphertext: row.destination_ciphertext,
      tag: row.destination_tag,
      ...(typeof row.destination_key_id === "string" && row.destination_key_id.length > 0
        ? { keyId: row.destination_key_id }
        : {}),
    };
    return decryptDestination(payoutKey(), encrypted);
  };

  const encryptedColumns = (destination: PayoutDestination): Record<string, unknown> => {
    const encrypted = encryptDestination(payoutKey(), destination);
    return {
      // The method is not a secret and makes a raw row legible; everything that identifies
      // a person or an account stays inside the ciphertext.
      method: destination.method,
      legal_name: "Encrypted payout destination",
      country: destination.country,
      currency: destination.currency,
      email: null,
      bank_details: null,
      destination_version: encrypted.version,
      destination_nonce: encrypted.nonce,
      destination_ciphertext: encrypted.ciphertext,
      destination_tag: encrypted.tag,
      destination_key_id: encrypted.keyId ?? null,
      destination_mask: JSON.stringify(maskDestination(destination)),
    };
  };

  const payoutProfileFromRow = (row: PayoutProfileRow): PayoutProfileRecord => {
    const destination = encryptedFromRow(row) ?? toPayoutProfile(row);
    return {
      uid: row.uid,
      ...destination,
      adultConfirmedAt: row.adult_confirmed_at ?? null,
      updatedAt: row.updated_at,
    };
  };

  const withdrawalFromRow = (row: WithdrawalRow): WithdrawalRecord => {
    const legacy = toWithdrawal(row);
    return { ...legacy, destination: encryptedFromRow(row) ?? legacy.destination };
  };

  const lazy = async (): Promise<SupabaseClient> => {
    if (client !== undefined) return client;

    const url = options.url ?? process.env["SUPABASE_URL"];
    const key = options.serviceRoleKey ?? process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (url === undefined || url === "" || key === undefined || key === "") {
      throw new Error(
        "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required to reach the database",
      );
    }

    const { createClient } = await import("@supabase/supabase-js");
    client = createClient(url, key, {
      // There is no user session here and nothing to persist: this client is the
      // service_role acting on its own behalf, in a runtime with no storage to speak of.
      auth: { persistSession: false, autoRefreshToken: false },
      // A deadline and a circuit breaker (dbGuard.ts): a struggling database gets room to
      // recover instead of a queue of 20-second requests.
      global: { fetch: databaseBreaker.fetch },
    });
    return client;
  };

  /** Rows, or a throw. A read that fails must never look like a read that found nothing. */
  const many = async <T>(context: string, run: (db: SupabaseClient) => PromiseLike<Response>): Promise<T[]> => {
    const { data, error } = await run(await lazy());
    if (error !== null) fail(context, error);
    return (data ?? []) as T[];
  };

  /** One row or null. */
  const maybe = async <T>(context: string, run: (db: SupabaseClient) => PromiseLike<Response>): Promise<T | null> => {
    const { data, error } = await run(await lazy());
    if (error !== null) fail(context, error);
    return (data ?? null) as T | null;
  };

  /** A scalar returned by an rpc. */
  const scalar = async <T>(context: string, run: (db: SupabaseClient) => PromiseLike<Response>): Promise<T> => {
    const { data, error } = await run(await lazy());
    if (error !== null) fail(context, error);
    return data as T;
  };

  /**
   * Turn a page limit into the query limit.
   *
   * One more than asked for, so the presence of a next page is a fact rather than a
   * guess. Returning a cursor whenever a page came back full would hand the caller a
   * cursor to an empty page every time the total is an exact multiple of the limit.
   */
  const overshoot = (page: Page): number => page.limit + 1;

  const cut = <T>(rows: T[], page: Page, cursorOf: (row: T) => string): { rows: T[]; nextCursor: string | null } => {
    const more = rows.length > page.limit;
    const kept = more ? rows.slice(0, page.limit) : rows;
    const last = kept.at(-1);
    return { rows: kept, nextCursor: more && last !== undefined ? cursorOf(last) : null };
  };

  const store: Store = {
    async getUser(uid) {
      const row = await maybe<UserRow>("getUser", (db) =>
        db.from("users").select(USER_COLS).eq("uid", uid).maybeSingle(),
      );
      return row === null ? null : toUser(row);
    },

    async putUser(user) {
      const { error } = await (await lazy()).from("users").upsert(fromUser(user));
      if (error !== null) fail("putUser", error);
    },

    async putAdvertiser(advertiser) {
      const { error } = await (await lazy()).from("advertisers").upsert(fromAdvertiser(advertiser));
      if (error !== null) fail("putAdvertiser", error);
    },

    async getAdvertiser(advertiserId) {
      const row = await maybe<AdvertiserRow>("getAdvertiser", (db) =>
        db.from("advertisers").select(ADVERTISER_COLS).eq("advertiser_id", advertiserId).maybeSingle(),
      );
      return row === null ? null : toAdvertiser(row);
    },

    async advertiserForOwner(uid) {
      // `contains` is the array containment operator: owner_uids @> {uid}. The gin index
      // is not needed at this table's size, but the operator is what keeps this one query
      // rather than a scan in JavaScript.
      const row = await maybe<AdvertiserRow>("advertiserForOwner", (db) =>
        db
          .from("advertisers")
          .select(ADVERTISER_COLS)
          .contains("owner_uids", [uid])
          .limit(1)
          .maybeSingle(),
      );
      return row === null ? null : toAdvertiser(row);
    },

    async putCampaign(campaign) {
      const { error } = await (await lazy()).from("campaigns").upsert(fromCampaign(campaign));
      if (error !== null) fail("putCampaign", error);
    },

    async getCampaign(campaignId) {
      const row = await maybe<CampaignRow>("getCampaign", (db) =>
        db.from("campaigns").select(CAMPAIGN_COLS).eq("campaign_id", campaignId).maybeSingle(),
      );
      return row === null ? null : toCampaign(row);
    },

    async campaignsForAdvertiser(advertiserId) {
      const rows = await many<CampaignRow>("campaignsForAdvertiser", (db) =>
        db
          .from("campaigns")
          .select(CAMPAIGN_COLS)
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false }),
      );
      return rows.map(toCampaign);
    },

    async activeCampaignsFor(_tags) {
      // Return every active campaign and let `campaignMatches` enforce context + region
      // rules in one place (including when a client sends no workspace context tags).
      const rows = await many<CampaignRow>("activeCampaignsFor", (db) =>
        db.from("campaigns").select(CAMPAIGN_COLS).eq("status", "active"),
      );
      return rows.map(toCampaign);
    },

    async liveImpressions() {
      const total = Number(await scalar<string>("liveImpressions", (db) => db.rpc("live_impressions")));
      if (!Number.isSafeInteger(total) || total < 0) throw new Error("Invalid live impressions total");
      return total;
    },

    async publicStats(now) {
      const db = await lazy();
      const results = await Promise.all([
        db.from("receipts").select("*", { count: "exact", head: true }).gt("cost_micros", 0),
        db.from("receipts").select("*", { count: "exact", head: true }).gt("cost_micros", 0).eq("outcome", "click"),
        db.from("campaigns").select("*", { count: "exact", head: true }).eq("status", "active"),
      ]);
      for (const result of results) if (result.error) fail("publicStats", result.error);
      const receipts = results[0]!.count ?? 0;
      const clicks = results[1]!.count ?? 0;
      // Developers are accounts that have done something - counted in Postgres
      // (`developer_counts`) by the same rule as `growth_stats`, because "exists a serve or an
      // activity day or a milestone" is not a PostgREST head count.
      let developers: { developers: number; developersThisWeek: number };
      try {
        developers = await scalar<{ developers: number; developersThisWeek: number }>(
          "publicStats",
          (client) => client.rpc("developer_counts", { p_now: now }),
        );
      } catch {
        // The function arrives with migration 20261003120000. Until it is applied, the
        // homepage counter keeps the old account count rather than failing outright.
        const [all, week] = await Promise.all([
          db.from("users").select("*", { count: "exact", head: true }).eq("status", "active"),
          db.from("users").select("*", { count: "exact", head: true }).eq("status", "active").gt("created_at", now - 7 * 86_400_000),
        ]);
        if (all.error) fail("publicStats", all.error);
        developers = { developers: all.count ?? 0, developersThisWeek: week.count ?? 0 };
      }
      return { impressions: receipts - clicks, clicks, activeCampaigns: results[2]!.count ?? 0, developers: Number(developers.developers), developersThisWeek: Number(developers.developersThisWeek) };
    },

    async growthStats(now): Promise<GrowthStats> {
      // Counted in Postgres (`growth_stats`): distinct-user windows cannot be expressed as
      // PostgREST head counts, and the alternative ships every serve across the wire.
      const raw = await scalar<Omit<GrowthStats, "creditedMicros" | "paidOutMicros"> & { creditedMicros: string; paidOutMicros?: string }>(
        "growthStats",
        (db) => db.rpc("growth_stats", { p_now: now }),
      );
      // `paidOutMicros` and the first-day journey arrive with migration 20261006180000; until
      // it is applied the older function answers without them.
      // Counted in the background since 20261204130000; `cachedAt` says when.
      const { cachedAt, ...counted } = raw as typeof raw & { cachedAt?: number | string };
      const countedAt = Number(cachedAt);
      return {
        ...counted,
        ...(cachedAt !== undefined && Number.isSafeInteger(countedAt) && countedAt > 0 ? { countedAt } : {}),
        creditedMicros: toMicros(raw.creditedMicros),
        paidOutMicros: toMicros(raw.paidOutMicros ?? "0"),
        funnel: { ...raw.funnel, journey: raw.funnel?.journey ?? [] },
      };
    },

    async growthDayBaseline(at) {
      const raw = await scalar<Record<string, number | string | null>>("growthDayBaseline", db => db.rpc("read_growth_day_baseline", { p_at: at }));
      return {
        developers: Number(raw["developers"]), active1d: Number(raw["active1d"]), active7d: Number(raw["active7d"]),
        active30d: Number(raw["active30d"]), returning7d: Number(raw["returning7d"]), adsShown: Number(raw["adsShown"]),
        creditedMicros: toMicros(raw["creditedMicros"]), paidOutMicros: raw["paidOutMicros"] == null ? null : toMicros(raw["paidOutMicros"]),
      };
    },

    async statsForCampaign(campaignId): Promise<CampaignStats> {
      // Aggregated in the database. The in-memory store folds every receipt in JavaScript,
      // which is correct for a test double and would mean shipping the whole receipts
      // table across the wire here.
      const rows = await many<{
        serves: number;
        impressions: number;
        clicks: number;
        spent_micros: string;
      }>("statsForCampaign", (db) => db.rpc("stats_for_campaign", { p_campaign_id: campaignId }));

      const row = rows[0];
      if (row === undefined) {
        return { campaignId, serves: 0, impressions: 0, clicks: 0, spentMicros: 0n };
      }

      return {
        campaignId,
        serves: Number(row.serves),
        impressions: Number(row.impressions),
        clicks: Number(row.clicks),
        spentMicros: toMicros(row.spent_micros),
      };
    },

    async transitionCampaignCommitment(input) {
      const result = await scalar<{
        ok: boolean;
        reason?: "not-found" | "insufficient-funds" | "invalid-state";
      }>("transitionCampaignCommitment", (db) =>
        db.rpc("transition_campaign_commitment", {
          p_advertiser_id: input.advertiserId,
          p_campaign_id: input.campaignId,
          p_next: input.next,
          p_spent_micros: fromMicros(input.spentMicros),
        }),
      );
      if (!result.ok) return { ok: false, reason: result.reason ?? "invalid-state" };
      const row = await maybe<CampaignRow>("transitionCampaignCommitment.read", (db) =>
        db.from("campaigns").select(CAMPAIGN_COLS).eq("campaign_id", input.campaignId).maybeSingle(),
      );
      return row === null
        ? { ok: false, reason: "not-found" }
        : { ok: true, campaign: toCampaign(row) };
    },

    async moveCampaignBudget(input) {
      // The function locks the advertiser, both campaigns and the source's spend row, and
      // applies `planBudgetMove` in SQL - see 20261009120000_campaign_budget_moves.sql.
      const result = await scalar<{ ok: boolean; reason?: CampaignBudgetMoveRefusal }>(
        "moveCampaignBudget",
        (db) =>
          db.rpc("move_campaign_budget", {
            p_advertiser_id: input.advertiserId,
            p_from_campaign_id: input.fromCampaignId,
            p_to_campaign_id: input.toCampaignId,
            p_amount_micros: fromMicros(input.amountMicros),
            p_max_budget_micros: fromMicros(input.maxBudgetMicros),
          }),
      );
      if (!result.ok) return { ok: false, reason: result.reason ?? "invalid-state" };
      const [advertiser, rows] = await Promise.all([
        maybe<AdvertiserRow>("moveCampaignBudget.advertiser", (db) =>
          db.from("advertisers").select(ADVERTISER_COLS).eq("advertiser_id", input.advertiserId).maybeSingle(),
        ),
        many<CampaignRow>("moveCampaignBudget.read", (db) =>
          db.from("campaigns").select(CAMPAIGN_COLS).in("campaign_id", [input.fromCampaignId, input.toCampaignId]),
        ),
      ]);
      const from = rows.find((row) => row.campaign_id === input.fromCampaignId);
      const to = rows.find((row) => row.campaign_id === input.toCampaignId);
      return advertiser === null || from === undefined || to === undefined
        ? { ok: false, reason: "not-found" }
        : { ok: true, advertiser: toAdvertiser(advertiser), from: toCampaign(from), to: toCampaign(to) };
    },

    /*
     * Artwork goes to Storage, not to a column.
     *
     * `upsert: true` because the key is derived from the creative id: re-submitting a
     * creative replaces its own artwork rather than leaving the old object orphaned.
     *
     * Storage is plain HTTPS on the same client, so it works on Cloudflare's runtime for
     * the same reason PostgREST does - there is no socket involved.
     */
    async putAsset(key, asset) {
      const { error } = await (await lazy()).storage
        .from(ASSET_BUCKET)
        .upload(key, asset.bytes, { contentType: asset.contentType, upsert: true });
      if (error !== null) fail("putAsset", error);
    },

    async getAsset(key) {
      const { data, error } = await (await lazy()).storage.from(ASSET_BUCKET).download(key);
      // A missing object is a 404 from Storage, which arrives as an error rather than as
      // empty data. That is "no such asset", not a failure worth throwing over.
      if (error !== null || data === null) return null;

      return {
        contentType: data.type === "" ? "application/octet-stream" : data.type,
        bytes: new Uint8Array(await data.arrayBuffer()),
      };
    },

    async putCreative(creative) {
      const { error } = await (await lazy()).from("creatives").upsert(fromCreative(creative));
      if (error !== null) fail("putCreative", error);
    },

    async getCreative(creativeId) {
      const row = await maybe<CreativeRow>("getCreative", (db) =>
        db.from("creatives").select(CREATIVE_COLS).eq("creative_id", creativeId).maybeSingle(),
      );
      return row === null ? null : toCreative(row);
    },

    async creativesForCampaign(campaignId) {
      const rows = await many<CreativeRow>("creativesForCampaign", (db) =>
        db
          .from("creatives")
          .select(CREATIVE_COLS)
          .eq("campaign_id", campaignId)
          .eq("status", "approved"),
      );
      return rows.map(toCreative);
    },

    async allCreativesForCampaign(campaignId) {
      const rows = await many<CreativeRow>("allCreativesForCampaign", (db) =>
        db.from("creatives").select(CREATIVE_COLS).eq("campaign_id", campaignId),
      );
      return rows.map(toCreative);
    },

    async recordServe(serve) {
      const { error } = await (await lazy()).from("serves").upsert(fromServe(serve));
      if (error !== null) fail("recordServe", error);
    },

    async findServe(uid, creativeId, at, servedBy) {
      const row = await maybe<ServeRow>("findServe", (db) => {
        let query = db
          .from("serves")
          .select(SERVE_COLS)
          .eq("uid", uid)
          .eq("creative_id", creativeId)
          .gt("expires_at", at);
        if (servedBy !== undefined) query = query.lte("served_at", servedBy);
        return query
          .order("served_at", { ascending: false })
          .limit(1)
          .maybeSingle();
      });
      return row === null ? null : toServe(row);
    },

    async marketPriceHistory(since) {
      const rows = await many<ServeRow>("marketPriceHistory", (db) =>
        db
          .from("serves")
          .select(SERVE_COLS)
          .gte("served_at", since)
          .eq("test", false)
          .order("served_at", { ascending: true })
          .limit(10_000),
      );
      const buckets = new Map<number, { total: bigint; count: bigint }>();
      for (const row of rows) {
        const price = BigInt(row.clearing_cpm_micros);
        if (price <= 0n) continue;
        const at = Math.floor(row.served_at / 3_600_000) * 3_600_000;
        const bucket = buckets.get(at) ?? { total: 0n, count: 0n };
        bucket.total += price;
        bucket.count += 1n;
        buckets.set(at, bucket);
      }
      return [...buckets.entries()].map(([at, bucket]) => ({
        at,
        clearingCpmMicros: bucket.total / bucket.count,
      }));
    },

    async createReceiptIfAbsent(receipt) {
      return scalar<boolean>("createReceiptIfAbsent", (db) =>
        db.rpc("create_receipt_if_absent", {
          p_receipt_id: receipt.receiptId,
          p_uid: receipt.uid,
          p_creative_id: receipt.creativeId,
          p_campaign_id: receipt.campaignId,
          p_outcome: receipt.outcome,
          p_credited_micros: fromMicros(receipt.creditedMicros),
          p_cost_micros: fromMicros(receipt.costMicros),
          p_created_at: receipt.createdAt,
        }),
      );
    },

    async settleReceipt({ receipt, earning }) {
      const delta = applyEntry(EMPTY_BALANCE, earning);
      return scalar<boolean>("settleReceipt", (db) =>
        db.rpc("settle_receipt", {
          p_receipt_id: receipt.receiptId,
          p_uid: receipt.uid,
          p_creative_id: receipt.creativeId,
          p_campaign_id: receipt.campaignId,
          p_outcome: receipt.outcome,
          p_credited_micros: fromMicros(receipt.creditedMicros),
          p_cost_micros: fromMicros(receipt.costMicros),
          p_receipt_created_at: receipt.createdAt,
          p_entry_id: earning.entryId,
          p_entry_kind: earning.kind,
          p_entry_micros: fromMicros(earning.micros),
          p_entry_ref_id: earning.refId,
          p_entry_created_at: earning.createdAt,
          p_entry_description: earning.description,
          p_available_delta: fromMicros(delta.availableMicros),
          p_lifetime_delta: fromMicros(delta.lifetimeMicros),
          p_pending_delta: fromMicros(delta.pendingWithdrawalMicros),
        }),
      );
    },

    async seriesForAdvertiser(advertiserId, since): Promise<SeriesPoint[]> {
      // Grouped in the database, like `statsForCampaign` and for the same reason: the
      // naive version pulls every receipt row across the wire to count it in JavaScript.
      const rows = await many<{
        day: string;
        campaign_id: string;
        impressions: number;
        clicks: number;
        spent_micros: string;
      }>("seriesForAdvertiser", (db) =>
        db.rpc("series_for_advertiser", { p_advertiser_id: advertiserId, p_since: since }),
      );

      return rows.map((row) => ({
        day: row.day,
        campaignId: row.campaign_id,
        impressions: Number(row.impressions),
        clicks: Number(row.clicks),
        spentMicros: toMicros(row.spent_micros),
      }));
    },

    async addActivity(delta) {
      // A function, not an upsert: two editor windows flushing at once would both read
      // the old row and both write their own delta over it, and the day would record
      // whichever landed second instead of the sum.
      const { error } = await (await lazy()).rpc("add_activity", {
        p_uid: delta.uid,
        p_day: delta.day,
        p_manual_chars: delta.manualChars,
        p_agent_chars: delta.agentChars,
        p_accepted_edits: delta.acceptedEdits,
        p_rejected_edits: delta.rejectedEdits,
        p_files_touched: delta.filesTouched,
        p_active_ms: delta.activeMs,
        p_sessions: delta.sessions,
        p_updated_at: delta.at,
      });
      if (error !== null) fail("addActivity", error);
    },

    async recordMilestones(uid, items) {
      // One call for the whole flush. A function rather than an upsert so "first" stays the
      // earliest and the count adds, whichever of two concurrent flushes lands second.
      const { error } = await (await lazy()).rpc("record_milestones", {
        p_uid: uid,
        p_items: items.map((item) => ({ name: item.name, at: item.at })),
      });
      if (error !== null) fail("recordMilestones", error);
    },

    async activityForUser(uid, sinceDay): Promise<ActivityDay[]> {
      const rows = await many<ActivityRow>("activityForUser", (db) =>
        db
          .from("activity_daily")
          .select(ACTIVITY_COLS)
          .eq("uid", uid)
          .gte("day", sinceDay)
          .order("day", { ascending: false }),
      );
      return rows.map(toActivity);
    },

    async appendEntryAndUpdateBalance(entry: LedgerEntry) {
      // The deltas, from the one implementation of what an entry does to a balance.
      // Folding onto the empty balance yields exactly the change, because every branch of
      // `applyEntry` is additive on the balance it is given.
      const delta = applyEntry(EMPTY_BALANCE, entry);

      const { error } = await (await lazy()).rpc("append_entry_and_update_balance", {
        p_entry_id: entry.entryId,
        p_uid: entry.uid,
        p_kind: entry.kind,
        p_micros: fromMicros(entry.micros),
        p_ref_id: entry.refId,
        p_created_at: entry.createdAt,
        p_description: entry.description,
        p_reason: entry.reason ?? null,
        p_admin_uid: entry.adminUid ?? null,
        p_provider_ref: entry.providerRef ?? null,
        p_currency: entry.currency ?? null,
        p_available_delta: fromMicros(delta.availableMicros),
        p_lifetime_delta: fromMicros(delta.lifetimeMicros),
        p_pending_delta: fromMicros(delta.pendingWithdrawalMicros),
      });

      if (error !== null) {
        // Same message and same shape as the in-memory store, so the callers that treat a
        // duplicate as a recoverable replay keep working against either implementation.
        if (error.code === UNIQUE_VIOLATION) {
          throw new Error(`ledger entry ${entry.entryId} already exists`);
        }
        fail("appendEntryAndUpdateBalance", error);
      }
    },

    async getBalance(uid): Promise<Balance> {
      const row = await maybe<BalanceRow>("getBalance", (db) =>
        db.from("balances").select(BALANCE_COLS).eq("uid", uid).maybeSingle(),
      );
      if (row === null) return EMPTY_BALANCE;
      return {
        availableMicros: toMicros(row.available_micros),
        lifetimeMicros: toMicros(row.lifetime_micros),
        pendingWithdrawalMicros: toMicros(row.pending_withdrawal_micros),
      };
    },

    async listEntries(uid, page): Promise<EntryPage> {
      const rows = await many<LedgerRow>("listEntries", (db) =>
        db
          .rpc("list_entries_page", { p_uid: uid, p_limit: overshoot(page), p_cursor: page.cursor })
          .select(LEDGER_COLS),
      );
      const { rows: kept, nextCursor } = cut(rows, page, (r) => r.entry_id);
      return { rows: kept.map(toEntry), nextCursor };
    },

    async addSpend(campaignId, micros) {
      const { error } = await (await lazy()).rpc("add_spend", {
        p_campaign_id: campaignId,
        p_micros: fromMicros(micros),
      });
      if (error !== null) fail("addSpend", error);
    },

    async getSpend(campaignId) {
      const row = await maybe<{ spent_micros: string }>("getSpend", (db) =>
        db
          .from("campaign_spend")
          .select("spent_micros::text")
          .eq("campaign_id", campaignId)
          .maybeSingle(),
      );
      return row === null ? 0n : toMicros(row.spent_micros);
    },

    async bumpRequestCount(uid, windowStart) {
      return scalar<number>("bumpRequestCount", (db) =>
        db.rpc("bump_request_count", { p_uid: uid, p_window_start: windowStart }),
      );
    },

    async createCreditOrder(order) {
      const { error } = await (await lazy()).from("advertiser_credit_orders").insert(fromCreditOrder(order));
      if (error !== null) fail("createCreditOrder", error);
    },

    async getCreditOrder(orderId) {
      const row = await maybe<CreditOrderRow>("getCreditOrder", (db) =>
        db
          .from("advertiser_credit_orders")
          .select(CREDIT_ORDER_COLS)
          .eq("order_id", orderId)
          .maybeSingle(),
      );
      return row === null ? null : toCreditOrder(row);
    },

    async putCreditOrder(order) {
      const { error } = await (await lazy())
        .from("advertiser_credit_orders")
        .upsert(fromCreditOrder(order));
      if (error !== null) fail("putCreditOrder", error);
    },

    async listCreditOrders(advertiserId) {
      const rows = await many<CreditOrderRow>("listCreditOrders", (db) =>
        db
          .from("advertiser_credit_orders")
          .select(CREDIT_ORDER_COLS)
          .eq("advertiser_id", advertiserId)
          .order("created_at", { ascending: false }),
      );
      return rows.map(toCreditOrder);
    },

    async recordReceiptPayment(payment) {
      await scalar("recordReceiptPayment", (db) => db.rpc("email_record_purchase_payment", {
        p_payment: payment.paymentId, p_webhook: payment.webhookId, p_subscription: payment.subscriptionId,
        p_order: payment.orderId, p_customer: payment.customerId, p_amount: payment.amountMinor,
        p_currency: payment.currency, p_paid_at: payment.paidAt, p_received_at: payment.receivedAt,
      }));
    },

    async applyCreditEvent(event) {
      const providerObjectId =
        event.type === "purchase"
          ? event.paymentId
          : event.type === "refund"
            ? event.refundId
            : event.disputeId;
      return scalar("applyCreditEvent", (db) =>
        db.rpc("apply_advertiser_credit_event", {
          p_webhook_id: event.webhookId,
          p_event_type: event.type,
          p_provider_object_id: providerObjectId,
          p_payment_id: event.paymentId,
          p_order_id: event.type === "purchase" ? event.orderId : null,
          p_session_id: event.type === "purchase" ? event.sessionId : null,
          p_amount_micros: fromMicros(event.amountMicros),
          p_currency: event.type === "purchase" ? event.currency : "USD",
          p_received_at: Date.now(),
        }),
      );
    },

    async createReport(report) {
      const { error } = await (await lazy()).from("reports").upsert(fromReport(report));
      if (error !== null) fail("createReport", error);
    },

    async adminOverview() {
      const db = await lazy();
      const exact = { head: true, count: "exact" } as const;
      const count = (response: { count: number | null; error: { message: string } | null }): number => {
        if (response.error) fail("adminOverview", response.error);
        if (response.count === null) throw new Error("supabase adminOverview: missing count");
        return response.count;
      };
      // Amounts are decimal strings. Keep the sum exact, even above the safe integer limit.
      const pending = async () => {
        let withdrawalsPending = 0;
        let held = 0n;
        let after: string | undefined;
        for (;;) {
          const query = db.from("withdrawals")
            .select("withdrawal_id,amount_micros::text", { count: "exact" })
            .in("status", ["requested", "approved"])
            .order("withdrawal_id")
            .limit(500);
          const result = await (after === undefined ? query : query.gt("withdrawal_id", after));
          const remaining = count(result);
          const rows = (result.data ?? []) as Pick<WithdrawalRow, "withdrawal_id" | "amount_micros">[];
          withdrawalsPending += rows.length;
          for (const row of rows) held += BigInt(row.amount_micros);
          if (rows.length === remaining) break;
          const last = rows.at(-1)?.withdrawal_id;
          if (!last || last === after) throw new Error("supabase adminOverview: incomplete withdrawal page");
          after = last;
        }
        return { withdrawalsPending, pendingWithdrawalMicros: held.toString() };
      };
      const [creatives, reports, advertisers, notices, payouts] = await Promise.all([
        db.from("creatives").select("*", exact).eq("status", "pending"),
        db.from("reports").select("*", exact).in("status", ["open", "triaged"]),
        db.from("advertisers").select("*", exact),
        db.from("notices").select("*", exact).eq("active", true),
        pending(),
      ]);
      return {
        creativesWaiting: count(creatives),
        reportsOpen: count(reports),
        advertisers: count(advertisers),
        noticesActive: count(notices),
        ...payouts,
      };
    },

    async listReports(page): Promise<ReportPage> {
      const rows = await many<ReportRow>("listReports", (db) =>
        db
          .rpc("list_reports_page", { p_limit: overshoot(page), p_cursor: page.cursor })
          .select(REPORT_COLS),
      );
      const { rows: kept, nextCursor } = cut(rows, page, (r) => r.report_id);
      return { rows: kept.map(toReport), nextCursor };
    },

    async getReport(reportId) {
      const row = await maybe<ReportRow>("getReport", (db) =>
        db.from("reports").select(REPORT_COLS).eq("report_id", reportId).maybeSingle(),
      );
      return row === null ? null : toReport(row);
    },

    async setReportStatus(reportId, status) {
      const rows = await many<{ report_id: string }>("setReportStatus", (db) =>
        db.from("reports").update({ status }).eq("report_id", reportId).select("report_id"),
      );
      // The returned rows are how "there was nothing to update" is told apart from
      // "updated": PostgREST reports both as a success with no error.
      return rows.length > 0;
    },

    async deleteReport(reportId) {
      const rows = await many<{ report_id: string }>("deleteReport", (db) =>
        db.from("reports").delete().eq("report_id", reportId).select("report_id"),
      );
      return rows.length > 0;
    },

    async getPayoutProfile(uid) {
      const row = await maybe<PayoutProfileRow>("getPayoutProfile", (db) =>
        db.from("payout_profiles").select(PAYOUT_PROFILE_COLS).eq("uid", uid).maybeSingle(),
      );
      return row === null ? null : payoutProfileFromRow(row);
    },

    async putPayoutProfile(profile) {
      const row = { ...fromPayoutProfile(profile), ...encryptedColumns(profile) };
      const { error } = await (await lazy())
        .from("payout_profiles")
        .upsert(row);
      if (error !== null) fail("putPayoutProfile", error);
    },

    async getPayoutCorridor(country, currency) {
      const row = await maybe<Record<string, unknown>>("getPayoutCorridor", (db) =>
        db
          .from("payout_corridors")
          .select("country,currency,enabled,required_fields,source_note,verified_at,updated_at,updated_by")
          .eq("country", country)
          .eq("currency", currency)
          .maybeSingle(),
      );
      return row === null
        ? null
        : {
            country: String(row["country"]),
            currency: String(row["currency"]),
            enabled: row["enabled"] === true,
            requiredFields: row["required_fields"] as import("../src/store.ts").PayoutFieldKind[],
            sourceNote: String(row["source_note"] ?? ""),
            verifiedAt: typeof row["verified_at"] === "number" ? row["verified_at"] : null,
            updatedAt: Number(row["updated_at"]),
            updatedBy: String(row["updated_by"]),
          };
    },

    async putPayoutCorridor(corridor) {
      const { error } = await (await lazy()).from("payout_corridors").upsert({
        country: corridor.country,
        currency: corridor.currency,
        enabled: corridor.enabled,
        required_fields: corridor.requiredFields,
        source_note: corridor.sourceNote,
        verified_at: corridor.verifiedAt,
        updated_at: corridor.updatedAt,
        updated_by: corridor.updatedBy,
      });
      if (error !== null) fail("putPayoutCorridor", error);
    },

    async listPayoutCorridors(enabledOnly) {
      let query = (await lazy())
        .from("payout_corridors")
        .select("country,currency,enabled,required_fields,source_note,verified_at,updated_at,updated_by")
        .order("country")
        .order("currency");
      if (enabledOnly) query = query.eq("enabled", true);
      const { data, error } = await query;
      if (error !== null) fail("listPayoutCorridors", error);
      return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
        country: String(row["country"]),
        currency: String(row["currency"]),
        enabled: row["enabled"] === true,
        requiredFields: row["required_fields"] as import("../src/store.ts").PayoutFieldKind[],
        sourceNote: String(row["source_note"] ?? ""),
        verifiedAt: typeof row["verified_at"] === "number" ? row["verified_at"] : null,
        updatedAt: Number(row["updated_at"]),
        updatedBy: String(row["updated_by"]),
      }));
    },

    async createWithdrawal(withdrawal) {
      // `insert`, not `upsert`: a second request that reuses an id is a bug, and the
      // unique violation is the only place it can still be caught.
      const row = { ...fromWithdrawal(withdrawal), ...encryptedColumns(withdrawal.destination) };
      const { error } = await (await lazy()).from("withdrawals").insert(row);
      if (error !== null) fail("createWithdrawal", error);
    },

    async reserveWithdrawal(withdrawal, entry) {
      const row = { ...fromWithdrawal(withdrawal), ...encryptedColumns(withdrawal.destination) };
      const delta = applyEntry(EMPTY_BALANCE, entry);
      return scalar<"created" | "in-flight" | "insufficient-funds">(
        "reserveWithdrawal",
        (db) => db.rpc("reserve_withdrawal", {
          p_withdrawal: row,
          p_entry: {
            entry_id: entry.entryId,
            uid: entry.uid,
            kind: entry.kind,
            micros: fromMicros(entry.micros),
            ref_id: entry.refId,
            created_at: entry.createdAt,
            description: entry.description,
            reason: entry.reason ?? null,
            admin_uid: entry.adminUid ?? null,
            provider_ref: entry.providerRef ?? null,
            currency: entry.currency ?? null,
          },
          p_available_delta: fromMicros(delta.availableMicros),
          p_lifetime_delta: fromMicros(delta.lifetimeMicros),
          p_pending_delta: fromMicros(delta.pendingWithdrawalMicros),
        }),
      );
    },

    // One rpc, one transaction: see supabase/migrations/20261119120000_earnings_to_credits.sql.
    async convertEarningsToCredits(input) {
      const result = await scalar<Record<string, unknown>>("convertEarningsToCredits", (db) =>
        db.rpc("convert_earnings_to_credits", {
          p_uid: input.uid,
          p_request: input.requestId,
          p_earnings: fromMicros(input.earningsMicros),
          p_credit: fromMicros(input.creditMicros),
          p_daily_cap: fromMicros(input.dailyCapMicros),
          p_day_start: input.dayStart,
          p_now: input.now,
          p_entry_id: input.entry.entryId,
          p_description: input.entry.description,
        }),
      );
      return conversionOutcomeFromRpc(input.uid, input.requestId, result);
    },

    async earningsConvertedSince(uid, dayStart) {
      const rows = await many<{ earnings_micros: string | number }>("earningsConvertedSince", (db) =>
        db.from("earnings_conversions").select("earnings_micros").eq("uid", uid).gte("created_at", dayStart),
      );
      return rows.reduce((sum, row) => sum + BigInt(row.earnings_micros), 0n);
    },

    async transitionWithdrawal(input) {
      const delta = input.entry === undefined ? EMPTY_BALANCE : applyEntry(EMPTY_BALANCE, input.entry);
      return scalar<boolean>("transitionWithdrawal", (db) => db.rpc("transition_withdrawal", {
        p_withdrawal_id: input.withdrawalId,
        p_expected_statuses: input.expectedStatuses,
        p_status: input.status,
        p_decided_at: input.decidedAt,
        p_decided_by: input.decidedBy,
        p_provider_ref: input.providerRef,
        p_note: input.note,
        p_evidence: input.evidence ?? null,
        p_entry: input.entry === undefined ? null : {
          entry_id: input.entry.entryId,
          uid: input.entry.uid,
          kind: input.entry.kind,
          micros: fromMicros(input.entry.micros),
          ref_id: input.entry.refId,
          created_at: input.entry.createdAt,
          description: input.entry.description,
          reason: input.entry.reason ?? null,
          admin_uid: input.entry.adminUid ?? null,
          provider_ref: input.entry.providerRef ?? null,
          currency: input.entry.currency ?? null,
        },
        p_available_delta: fromMicros(delta.availableMicros),
        p_lifetime_delta: fromMicros(delta.lifetimeMicros),
        p_pending_delta: fromMicros(delta.pendingWithdrawalMicros),
      }));
    },

    async getWithdrawal(withdrawalId) {
      const row = await maybe<WithdrawalRow>("getWithdrawal", (db) =>
        db
          .from("withdrawals")
          .select(WITHDRAWAL_COLS)
          .eq("withdrawal_id", withdrawalId)
          .maybeSingle(),
      );
      return row === null ? null : withdrawalFromRow(row);
    },

    async putWithdrawal(withdrawal) {
      const row = { ...fromWithdrawal(withdrawal), ...encryptedColumns(withdrawal.destination) };
      const { error } = await (await lazy())
        .from("withdrawals")
        .upsert(row);
      if (error !== null) fail("putWithdrawal", error);
    },

    async withdrawalsForUser(uid) {
      const rows = await many<WithdrawalRow>("withdrawalsForUser", (db) =>
        db
          .from("withdrawals")
          .select(WITHDRAWAL_COLS)
          .eq("uid", uid)
          .order("created_at", { ascending: false })
          .order("withdrawal_id", { ascending: false }),
      );
      return rows.map(withdrawalFromRow);
    },

    async listWithdrawals(status, page): Promise<WithdrawalPage> {
      const rows = await many<WithdrawalRow>("listWithdrawals", (db) =>
        db
          .rpc("list_withdrawals_page", {
            p_limit: overshoot(page),
            p_status: status,
            p_cursor: page.cursor,
          })
          .select(WITHDRAWAL_COLS),
      );
      const { rows: kept, nextCursor } = cut(rows, page, (r) => r.withdrawal_id);
      return { rows: kept.map(withdrawalFromRow), nextCursor };
    },

    async listUsers(page): Promise<UserPage> {
      const rows = await many<UserRow>("listUsers", (db) =>
        db
          .rpc("list_users_page", { p_limit: overshoot(page), p_cursor: page.cursor })
          .select(USER_COLS),
      );
      const { rows: kept, nextCursor } = cut(rows, page, (r) => r.uid);
      return { rows: kept.map(toUser), nextCursor };
    },

    async listAdvertisers() {
      const rows = await many<AdvertiserRow>("listAdvertisers", (db) =>
        db.from("advertisers").select(ADVERTISER_COLS).order("created_at", { ascending: false }),
      );
      return rows.map(toAdvertiser);
    },

    async putNotice(notice) {
      const { error } = await (await lazy()).from("notices").upsert(fromNotice(notice));
      if (error !== null) fail("putNotice", error);
    },

    async getNotice(noticeId) {
      const row = await maybe<NoticeRow>("getNotice", (db) =>
        db.from("notices").select(NOTICE_COLS).eq("notice_id", noticeId).maybeSingle(),
      );
      return row === null ? null : toNotice(row);
    },

    async listNotices(options_) {
      const rows = await many<NoticeRow>("listNotices", (db) => {
        const query = db.from("notices").select(NOTICE_COLS).order("created_at", { ascending: false });
        return options_.activeOnly ? query.eq("active", true) : query;
      });
      return rows.map(toNotice);
    },

    async listStatusIncidents() {
      const rows = await many<StatusIncidentRow>("listStatusIncidents", (db) =>
        db.from("status_incidents").select(STATUS_INCIDENT_COLS).order("created_at", { ascending: false }),
      );
      return rows.map(toStatusIncident);
    },

    async listStatusIncidentUpdates() {
      const rows = await many<StatusIncidentUpdateRow>("listStatusIncidentUpdates", (db) =>
        db.from("status_incident_updates").select(STATUS_INCIDENT_UPDATE_COLS).order("created_at", { ascending: false }),
      );
      return rows.map(toStatusIncidentUpdate);
    },

    async getStatusIncident(incidentId) {
      const row = await maybe<StatusIncidentRow>("getStatusIncident", (db) =>
        db.from("status_incidents").select(STATUS_INCIDENT_COLS).eq("incident_id", incidentId).maybeSingle(),
      );
      return row === null ? null : toStatusIncident(row);
    },

    // The incident and its first update are two rows that must land together.
    async createStatusIncident(incident, firstUpdate) {
      const { error } = await (await lazy()).rpc("status_create_incident", {
        p_incident_id: incident.incidentId,
        p_update_id: firstUpdate.updateId,
        p_title: incident.title,
        p_impact: incident.impact,
        p_status: incident.status,
        p_body: firstUpdate.body,
        p_author_uid: incident.authorUid,
        p_at: incident.createdAt,
      });
      if (error !== null) fail("createStatusIncident", error);
    },

    async addStatusIncidentUpdate(incidentId, update) {
      const { data, error } = await (await lazy()).rpc("status_add_incident_update", {
        p_incident_id: incidentId,
        p_update_id: update.updateId,
        p_status: update.status,
        p_body: update.body,
        p_author_uid: update.authorUid,
        p_at: update.createdAt,
      });
      if (error !== null) fail("addStatusIncidentUpdate", error);
      return data === true;
    },

    async creativesByStatus(status) {
      const rows = await many<CreativeRow>("creativesByStatus", (db) =>
        db.from("creatives").select(CREATIVE_COLS).eq("status", status),
      );
      return rows.map(toCreative);
    },

    async putPost(post) {
      const { error } = await (await lazy()).from("posts").upsert(fromPost(post));
      if (error !== null) fail("putPost", error);
    },

    async getPost(slug) {
      const row = await maybe<PostRow>("getPost", (db) =>
        db.from("posts").select(POST_COLS).eq("slug", slug).maybeSingle(),
      );
      return row === null ? null : toPost(row);
    },

    async listPosts(options_) {
      // `sort_at` is the generated `coalesce(published_at, updated_at)` column: a draft
      // sorts by when it was last edited, a published post by when it went out.
      const rows = await many<PostRow>("listPosts", (db) => {
        const query = db.from("posts").select(POST_COLS).order("sort_at", { ascending: false });
        return options_.publishedOnly ? query.eq("status", "published") : query;
      });
      return rows.map(toPost);
    },

    async putRelease(release) {
      const { error } = await (await lazy()).from("releases").upsert(fromRelease(release));
      if (error !== null) fail("putRelease", error);
    },

    async getRelease(version) {
      const row = await maybe<ReleaseRow>("getRelease", (db) =>
        db.from("releases").select(RELEASE_COLS).eq("version", version).maybeSingle(),
      );
      return row === null ? null : toRelease(row);
    },

    async listReleases(options_) {
      const rows = await many<ReleaseRow>("listReleases", (db) => {
        const query = db.from("releases").select(RELEASE_COLS).order("sort_at", { ascending: false });
        return options_.publishedOnly ? query.eq("status", "published") : query;
      });
      return rows.map(toRelease);
    },

    async setTestServe(uid, creativeId) {
      const { error } = await (await lazy())
        .from("test_serves")
        .upsert({ uid, creative_id: creativeId });
      if (error !== null) fail("setTestServe", error);
    },

    async takeTestServe(uid) {
      // Delete-returning, in the database. A read followed by a delete would let two
      // concurrent requests both see the queued creative and both serve it.
      return scalar<string | null>("takeTestServe", (db) =>
        db.rpc("take_test_serve", { p_uid: uid }),
      );
    },

    async getConfig(): Promise<ServingConfig> {
      const row = await maybe<ConfigRow>("getConfig", (db) =>
        db.from("serving_config").select(CONFIG_COLS).eq("id", 1).maybeSingle(),
      );
      if (row === null) {
        throw new Error(
          "serving_config row 1 is missing - run supabase/migrations/20260824000000_init.sql",
        );
      }
      return toConfig(row);
    },

    async putConfig(config) {
      const { error } = await (await lazy()).from("serving_config").upsert(fromConfig(config));
      if (error !== null) fail("putConfig", error);
    },

    // One editor's batch: a function rather than an upsert so concurrent flushes add up.
    async recordModelOutcomes(day, items) {
      const { error } = await (await lazy()).rpc("record_model_outcomes", {
        p_items: items.map((item) => ({ day, provider: item.provider, model: item.model, outcome: item.outcome, ms: item.ms })),
      });
      if (error !== null) fail("recordModelOutcomes", error);
    },

    async modelStatusBuckets(from, to) {
      const { data, error } = await (await lazy()).rpc("read_model_status_buckets", { p_from: from, p_to: to });
      if (error !== null) fail("modelStatusBuckets", error);
      if (!Array.isArray(data)) throw new Error("Invalid model status buckets");
      return data as import("../src/statusTelemetry.ts").StatusBucketRow[];
    },

    async modelOutcomesSince(day) {
      const rows = await many<{ day: string; provider: string; model: string; outcome: string; count: number; total_ms: number | string }>(
        "modelOutcomesSince",
        (db) => db.from("model_outcomes").select("day, provider, model, outcome, count, total_ms").gte("day", day).limit(20_000),
      );
      return rows.map((row) => ({
        day: row.day,
        provider: row.provider,
        model: row.model,
        outcome: row.outcome,
        count: Number(row.count),
        totalMs: Number(row.total_ms),
      }));
    },

    /*
     * The admin panel's model list curation: one row, id 1. The document was validated by
     * `parseModelCatalog` before it reached here; jsonb keeps it whole.
     */
    ...createTagflowStore(lazy),
    adNetworks: createAdNetworkStore(lazy),
    networkImpressions: createNetworkImpressionStore(lazy),
    networkClicks: createNetworkClickStore(lazy),
    earningReviews: createEarningReviewStore(lazy),
    abuse: createAbuseStore(lazy),
    adIntegrity: createAdIntegrityStore(lazy),
    adSafety: createAdSafetyStore(lazy),
    cardProofs: createCardProofStore(lazy),
    trafficSignals: createTrafficSignalStore(lazy),
    adPlaceViews: createAdPlaceViewStore(lazy),
    advertiserApi: createAdvertiserApiStore(lazy),
    advertiserBehaviour: createAdvertiserBehaviourStore(lazy),
    adHealth: createAdHealthStore(lazy),
    advertiserOffer: createAdvertiserOfferStore(lazy),
    siteHome: createSiteHomeStore(lazy),
    accountDeletion: createAccountDeletionStore(lazy),
    earningHolds: createEarningHoldStore(lazy),
    async getModelCatalog() {
      const row = await maybe<{ overrides: unknown; updated_at: number | string; updated_by: string }>("getModelCatalog", (db) =>
        db.from("model_catalog").select("overrides, updated_at, updated_by").eq("id", 1).maybeSingle(),
      );
      if (row === null) return null;
      return {
        overrides: row.overrides as import("../src/modelCatalog.ts").ModelCatalog,
        updatedAt: Number(row.updated_at),
        updatedBy: row.updated_by,
      };
    },

    async putModelCatalog(record) {
      const { error } = await (await lazy()).from("model_catalog").upsert({
        id: 1,
        overrides: record.overrides,
        updated_at: record.updatedAt,
        updated_by: record.updatedBy,
      });
      if (error !== null) fail("putModelCatalog", error);
    },

    /* ── Referrals: `20261007120000_referrals.sql` ─────────────────────── */

    async getReferralConfig() {
      const row = await maybe<ReferralConfigRow>("getReferralConfig", (db) =>
        db.from("referral_config").select(REFERRAL_CONFIG_COLS).eq("id", 1).maybeSingle(),
      );
      return row === null ? { ...DEFAULT_REFERRAL_CONFIG, houseAdvertiserIds: [] } : toReferralConfig(row);
    },

    async putReferralConfig(config) {
      const { error } = await (await lazy()).from("referral_config").upsert(fromReferralConfig(config));
      if (error !== null) fail("putReferralConfig", error);
    },

    async getRefCode(code) {
      const row = await maybe<RefCodeRow>("getRefCode", (db) =>
        db.from("ref_codes").select(REF_CODE_COLS).eq("code", code).maybeSingle(),
      );
      return row === null ? null : toRefCode(row);
    },

    async refCodeForOwner(uid) {
      const row = await maybe<RefCodeRow>("refCodeForOwner", (db) =>
        db.from("ref_codes").select(REF_CODE_COLS).eq("owner_uid", uid).maybeSingle(),
      );
      return row === null ? null : toRefCode(row);
    },

    async createRefCode(record) {
      // The primary key and `ref_codes_owner_idx` are what refuse a duplicate, including the
      // second of two first requests racing to make one account's code.
      const { error } = await (await lazy()).from("ref_codes").insert(fromRefCode(record));
      if (error === null) return true;
      if (error.code === UNIQUE_VIOLATION) return false;
      fail("createRefCode", error);
    },

    async updateRefCode(code, patch) {
      const changes: Record<string, unknown> = {};
      if (patch.label !== undefined) changes["label"] = patch.label;
      if (patch.active !== undefined) changes["active"] = patch.active;
      if (patch.showName !== undefined) changes["show_name"] = patch.showName;
      const rows = await many<RefCodeRow>("updateRefCode", (db) =>
        db.from("ref_codes").update(changes).eq("code", code).select(REF_CODE_COLS),
      );
      const row = rows[0];
      return row === undefined ? null : toRefCode(row);
    },

    async listCampaignCodes() {
      const rows = await many<RefCodeRow>("listCampaignCodes", (db) =>
        db.from("ref_codes").select(REF_CODE_COLS).is("owner_uid", null).order("created_at", { ascending: false }),
      );
      return rows.map(toRefCode);
    },

    async getAttribution(kind, subjectId) {
      const row = await maybe<AttributionRow>("getAttribution", (db) =>
        db.from("attributions").select(ATTRIBUTION_COLS).eq("subject_kind", kind).eq("subject_id", subjectId).maybeSingle(),
      );
      return row === null ? null : toAttribution(row);
    },

    async createAttribution(record) {
      const { error } = await (await lazy()).from("attributions").insert(fromAttribution(record));
      if (error === null) return true;
      if (error.code === UNIQUE_VIOLATION) return false;
      fail("createAttribution", error);
    },

    async settleReferrals(day, now) {
      const raw = await scalar<{ referrers: number; micros: string }>("settleReferrals", (db) =>
        db.rpc("settle_referrals", { p_day: day, p_now: now }),
      );
      return { referrers: Number(raw.referrers), micros: toMicros(raw.micros) };
    },

    async referralSummary(uid, now) {
      const raw = await scalar<Parameters<typeof toReferrerSummary>[0]>("referralSummary", (db) =>
        db.rpc("referral_summary", { p_uid: uid, p_now: now }),
      );
      return toReferrerSummary(raw);
    },

    async referralSourceFacts(since) {
      const rows = await many<SourceFactRow>("referralSourceFacts", (db) =>
        db.rpc("referral_source_facts", { p_since: since }),
      );
      return rows.map(toSourceFact);
    },

    async referralsForUser(uid) {
      const raw = await scalar<{ invitedBy: AttributionRecord | null; invited: AttributionRecord[] }>(
        "referralsForUser",
        (db) => db.rpc("referrals_for_user", { p_uid: uid }),
      );
      return { invitedBy: raw.invitedBy ?? null, invited: raw.invited ?? [] };
    },

    async writeAudit(record) {
      const { error } = await (await lazy()).from("audit_log").insert(fromAudit(record));
      if (error !== null) fail("writeAudit", error);
    },

    async listAudit() {
      // Insertion order, which the identity column gives for free and `at` does not: two
      // admin actions in the same millisecond are not unusual.
      const rows = await many<AuditRow>("listAudit", (db) =>
        db.from("audit_log").select(AUDIT_COLS).order("id", { ascending: true }),
      );
      return rows.map(toAudit);
    },

    async isAdmin(email) {
      // `maybeSingle` semantics via the shared helper: a miss is null, not an error.
      const row = await maybe<{ email: string }>("isAdmin", (db) =>
        db.from("admins").select("email").eq("email", email.toLowerCase()).maybeSingle(),
      );
      return row !== null;
    },

    async listAdmins() {
      const rows = await many<AdminRow>("listAdmins", (db) =>
        db.from("admins").select(ADMIN_COLS).order("added_at", { ascending: false }),
      );
      return rows.map(toAdmin);
    },

    async addAdmin(record) {
      // `ignoreDuplicates` turns the unique violation into an empty result, which is what
      // "false when they were already an admin" means without reading first and racing.
      const rows = await many<AdminRow>("addAdmin", (db) =>
        db.from("admins").upsert(fromAdmin(record), { onConflict: "email", ignoreDuplicates: true }).select(ADMIN_COLS),
      );
      return rows.length > 0;
    },

    async removeAdmin(email) {
      const rows = await many<AdminRow>("removeAdmin", (db) =>
        db.from("admins").delete().eq("email", email.toLowerCase()).select(ADMIN_COLS),
      );
      return rows.length > 0;
    },

    async countAdmins() {
      const rows = await many<{ email: string }>("countAdmins", (db) => db.from("admins").select("email"));
      return rows.length;
    },
  };
  return withHotCaches(store);
}

/** One breaker per isolate, shared by every store the isolate makes. */
const databaseBreaker = createBreaker((input, init) => fetch(input, init));

/**
 * The reads every request makes - the AI catalogue, serving config, "is this an admin" - from
 * memory for a few seconds, and from the last good copy while the database is unreachable.
 * Saving any of them clears its copy, so an administrator's change applies on the next request
 * in this isolate and within the TTL everywhere else.
 */
function withHotCaches(store: Store): Store {
  const config = cached(() => store.getConfig(), { ttlMs: 30_000, staleMs: 6 * 3_600_000 });
  const tagflow = cached(() => store.getTagflowConfig(), { ttlMs: 30_000, staleMs: 6 * 3_600_000 });
  const admins = cachedBy((email) => store.isAdmin(email), { ttlMs: 60_000, staleMs: 3_600_000, max: 500 });
  // Public counters every landing-page visitor polls; each is a set of whole-table counts.
  const impressions = cached(() => store.liveImpressions(), { ttlMs: 120_000, staleMs: 24 * 3_600_000 });
  // "This week" in the stats moves by at most the two minutes a copy is kept.
  const stats = cached(() => store.publicStats(Date.now()), { ttlMs: 120_000, staleMs: 24 * 3_600_000 });
  // Every authenticated request reads its user row. A ban applies at once in the isolate that
  // wrote it (putUser forgets the entry) and within 5 s in every other one: a ban has to bite
  // on the banned person's next request, not a while later.
  const users = cachedBy((uid) => store.getUser(uid), { ttlMs: 5_000, staleMs: 600_000, max: 5_000 });
  // Every included-AI request reads the account's AI policy, which only an administrator changes;
  // a block or new allowance applies here at once and within 30 s in every other isolate.
  const policies = cachedBy((uid) => store.getTagflowPolicy(uid), { ttlMs: 30_000, staleMs: 600_000, max: 5_000 });
  // Every ad serve reads the live campaigns for its tags and each one's approved artwork; both
  // change only when an advertiser or administrator edits them. Spend is never cached, so a
  // campaign that runs out of budget still stops at once.
  const campaigns = cachedBy((_key) => store.activeCampaignsFor([]), { ttlMs: 30_000, staleMs: 600_000, max: 16 });
  const artwork = cachedBy((campaignId) => store.creativesForCampaign(campaignId), { ttlMs: 30_000, staleMs: 600_000, max: 2_000 });
  // Every paid-model request reads the account's plan and boost. Plans carry their own end time,
  // so a cached plan never outlives its period; a new gift or boost applies within 30 s.
  const planStates = createAiPlanCache((uid, now) => store.getAiPlanState(uid, now));
  const forgetPlans = (uid: string): void => { if (uid === "*") planStates.clear(); else planStates.forget(uid); };
  return {
    ...store,
    getConfig: () => config.get(),
    async putConfig(next) { await store.putConfig(next); config.clear(); },
    getTagflowConfig: () => tagflow.get(),
    async putTagflowConfig(record) { await store.putTagflowConfig(record); tagflow.clear(); },
    isAdmin: (email) => admins.get(email.toLowerCase()),
    getUser: (uid) => users.get(uid),
    liveImpressions: () => impressions.get(),
    publicStats: () => stats.get(),
    async putUser(user) { await store.putUser(user); users.forget(user.uid); },
    getTagflowPolicy: (uid) => policies.get(uid),
    activeCampaignsFor: (_tags) => campaigns.get("all"),
    creativesForCampaign: (campaignId) => artwork.get(campaignId),
    async putCampaign(campaign) { await store.putCampaign(campaign); campaigns.clear(); },
    async transitionCampaignCommitment(input) { const result = await store.transitionCampaignCommitment(input); campaigns.clear(); return result; },
    async moveCampaignBudget(input) { const result = await store.moveCampaignBudget(input); campaigns.clear(); return result; },
    async putCreative(creative) { await store.putCreative(creative); artwork.forget(creative.campaignId); },
    getAiPlanState: (uid, now) => planStates.get(uid, now),
    async applySubscriptionEvent(event) { const result = await store.applySubscriptionEvent(event); if (event.uid !== null) forgetPlans(event.uid); return result; },
    async giftPlan(uid, plan, days, adminUid, note, now) { await store.giftPlan(uid, plan, days, adminUid, note, now); forgetPlans(uid); },
    async boostAllowance(uid, weeklyTokens, endsAt, adminUid, note, now) { await store.boostAllowance(uid, weeklyTokens, endsAt, adminUid, note, now); forgetPlans(uid); },
    async redeemPromo(code, uid, now) { const result = await store.redeemPromo(code, uid, now); forgetPlans(uid); return result; },
    async putTagflowPolicy(uid, policy) { await store.putTagflowPolicy(uid, policy); policies.forget(uid); },
    async addAdmin(record) { const added = await store.addAdmin(record); admins.clear(); return added; },
    async removeAdmin(email) { const removed = await store.removeAdmin(email); admins.clear(); return removed; },
  };
}
