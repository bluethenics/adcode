/**
 * Routing and error mapping.
 *
 * Deliberately the least clever file in the service: a bug in `money.ts` is expensive and
 * quiet, a bug here is obvious the first time anyone calls the endpoint. All the logic
 * worth testing hard lives in the modules this one wires together.
 */
import { UNSUBSCRIBE_TOKEN, type MailingStore, type SendResult } from "./mailing.ts";
import { handleAnnounce } from "./announcements.ts";
import { BANNED_HEADERS, bannedBody } from "./accountBan.ts";
import { DomainRefused, domainRefusal, normalizeDomain, parseAbuseSettings, parseBanRequest, parseDomainBlock } from "./abuse.ts";
import { verifyMailingWebhook } from "./mailingDelivery.ts";
import { STATUS_TOKEN, parseSubscribe, type StatusAlertStore } from "./statusAlerts.ts";
import type { AccountIdentity } from "./accountIdentity.ts";
import type { WorkerSecrets } from "./workerSecrets.ts";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { once } from "node:events";
import { createTagflowHandler, isTagflowPath } from "./tagflow.ts";
import { createRelayCleaner, deleteAccount, readDeletionPreview, type AccountDeletionDeps } from "./accountDeletion.ts";
import { authenticate, type TokenVerifier } from "./auth.ts";
import { handleAdNetworkAdmin, servesTestCards, type AdNetworkRuntime } from "./adNetworks.ts";
import { readAdNetworkArtwork, readCreativeArtwork } from "./adNetworkArtwork.ts";
import { relayImprezia } from "./impreziaProxy.ts";
import { MANUAL_PAUSE_REASON, UNVERIFIED_CARD_MESSAGE, parseAdSafety, parseHoldRelease, readAdSafety } from "./adSafety.ts";
import { placeViewRows, type AdPlacesAnswer } from "./adPlaces.ts";
import { adminOffer, isBonusOrder, parseAdvertiserOffer, publicOffer, readAdvertiserOffer } from "./advertiserOffer.ts";
import { parseSiteHome, publicSiteHome, readSiteHome } from "./siteHome.ts";
import { sponsoredNetworks } from "./sponsoredNetworks.ts";
import { GRAVITY_ENABLED, GRAVITY_PRODUCTION, GRAVITY_REQUESTS_PER_MINUTE, parseGravityAdInput, requestGravityAds, type GravityDeps } from "./gravityAds.ts";
import { ADTENTION_LIVE, ADTENTION_REQUESTS_PER_MINUTE, adtentionCardId, parseAdtentionLineInput, requestAdtentionLine, type AdtentionDeps } from "./adtentionAds.ts";
import { SPONSORED_CLICKS_PER_MINUTE, parseNetworkClick } from "./networkClicks.ts";
import { checkClaim, createMemoryAdIntegrityStore, parseConversationId, withoutPausedNetworks } from "./adIntegrity.ts";
import { IMPREZIA_CARD_PREFIX, creditNetworkImpression, parseNetworkImpression, sponsoredCardRate, withNetworkImpressions } from "./networkImpressions.ts";
import { HELD_MESSAGE, TOO_FAST_PER_DAY, earningsHeld, isHeld, reviewAccount } from "./earningReview.ts";
import { handleDecideEarningReview, handleListEarningReviews } from "./earningReviewRoutes.ts";
import { handleServe } from "./serve.ts";
import { edgeCountry, edgeNetwork, regionTag } from "./regions.ts";
import { TRAFFIC_MESSAGE, assessTraffic, connectionHash, connectionOf } from "./adTraffic.ts";
import { isStopReason, summarizeAdvertiserBehaviour } from "./advertiserBehaviour.ts";
import { handleReceipts } from "./receipts.ts";
import { handleBalance, handleLedger } from "./balance.ts";
import { handleConversionQuote, handleConvertEarnings } from "./earningsConversionRoutes.ts";
import { handleConfig } from "./config.ts";
import {
  handleAdminLedger,
  handleListPosts,
  handleListUsers,
  handleQueueTestServe,
  handleRehostAssets,
  handleReviewQueue,
  handleSavePost,
  handleSavePostAsset,
  parsePostAsset,
  handleSetCreativeStatus,
  handleSetUserStatus,
  CannotBanSelfError,
  handleListAdvertisers,
  handleAdminCampaigns,
  handleAdminActiveAds,
  handleSetAdvertiserStatus,
  handlePublishNotice,
  handleRetractNotice,
  handleAddAdmin,
  handleListAdmins,
  handleRemoveAdmin,
  handleListNotices,
  parseAdminEmail,
  parseNotice,
  parsePost,
  parseRelease,
  handleDraftRelease,
  handleListReleases,
  handleOverview,
  handleSaveRelease,
} from "./admin.ts";
import { parseReceiptsRequest, parseReportRequest, parseServeRequest } from "./contract.ts";
import {
  parseDecisionNote,
  parsePayoutProfile,
  parseProviderRef,
  parseWithdrawalAmount,
} from "./contract.ts";
import {
  handleAdminListReports,
  handleDeleteReport,
  handleReportReply,
  handleSetReportStatus,
  handleSubmitReport,
} from "./reports.ts";
import {
  adjustBalance,
  cancelWithdrawal,
  approveWithdrawal,
  listWithdrawals,
  markWithdrawalPaid,
  markWithdrawalFailed,
  readPayouts,
  readWithdrawalDestination,
  rejectWithdrawal,
  requestWithdrawal,
  returnWithdrawal,
  savePayoutProfile,
  type Outcome as PayoutOutcome,
  type PayoutError,
} from "./withdrawals.ts";
import { checkRate, windowStartFor } from "./rateLimit.ts";
import { parseSiteUrl, readSiteInfo } from "./siteInfo.ts";
import { corsHeaders } from "./cors.ts";
import {
  campaignSeries,
  createAdvertiser,
  createCampaign,
  createCreative,
  getMyAdvertiser,
  listCampaigns,
  listCreatives,
  setCampaignStatus,
  moveCampaignBudget,
  PORTAL_LIMITS,
  type AdvertiserError,
  type Outcome,
} from "./advertisers.ts";
import { ACTIVITY_LIMITS, readActivity, recordActivity } from "./activity.ts";
import { parseMilestones, recordMilestones } from "./milestones.ts";
import {
  parseActivity,
  parseAdjustment,
  parseCampaign,
  parseBudgetMove,
  parseCreateAdvertiser,
  parseCreative,
} from "./contract.ts";
import { handleFundingWebhook } from "./funding.ts";
import type { PaymentProvider } from "./payments.ts";
import { createCreditCheckout } from "./creditOrders.ts";
import { readDemand, servableBids } from "./demand.ts";
import { PAYOUT_FIELD_KINDS } from "./payoutCorridors.ts";
import { createMemoryStore } from "./memoryStore.ts";
import { isSafeAssetKey } from "./assets.ts";
import type { Clock, IdGen, Store } from "./store.ts";
import { isAutomatedAgent, parseWebsiteEvents, summarizeWebsiteEvents, type WebsiteAnalyticsStore } from "./websiteAnalytics.ts";
import { parseAppUsage, summarizeAppUsage, utcDay, type AppUsageStore } from "./appUsage.ts";
import { batchInstall, parseProductBatch, summarizeProductUsage, type ProductAnalyticsStore } from "./productAnalytics.ts";
import { RETENTION_LIMITS, SUMMARY_STALE_MS, UID, clampEvents, parseRetentionEvents, reasonFrom, silentDaysFrom, type RetentionEvent, type RetentionStore, type StoredEvent } from "./retention.ts";
import { parseActivationEvents, type ActivationEvent } from "./activation.ts";
import { isApplicationStatus, parseProviderApplication, type ProviderApplicationStore } from "./providerApplications.ts";
import { keyHint, parseProviderModels, submissionKeyId, type ProviderModelStore } from "./providerModels.ts";
import { adNetworkEncryptionKeys, encryptAdNetworkKey } from "./adNetworkCrypto.ts";
import { clickKeySource, clickTrackingCache, signServe, trackedLink } from "./advertiserClicks.ts";
import { bucketMsForHours, normalizeHealthHours, summarizeAdHealth } from "./adHealth.ts";
import { growthToWire } from "./growth.ts";
import { parseModelCatalog, readModelCatalog, saveModelCatalog } from "./modelCatalog.ts";
import { parseModelOutcomes, readModelHealth, recordModelOutcomes } from "./modelOutcomes.ts";
import { doneCardDocument, type DoneCardContent } from "./doneCard.ts";
import { LIFECYCLE_KINDS, isLifecycleKind, type LifecycleAdminStore, type LifecycleKind } from "./lifecycleEmails.ts";
import {
  STATUS_WINDOW_DAYS,
  handleAddStatusIncidentUpdate,
  handleCreateStatusIncident,
  handleListStatus,
  parseIncidentDraft,
  parseIncidentUpdate,
  readStatusView,
  readStatusViewResilient,
} from "./status.ts";
import {
  ReferralsUnavailable,
  attributeAdvertiser,
  awardReport,
  claimReferral,
  createCampaignCode,
  listCampaignCodes,
  lookupInvite,
  parseAward,
  parseClaim,
  parseCodePatch,
  parseNewCampaignCode,
  parseReferralConfig,
  parseSettleDay,
  parseShowName,
  readMyReferrals,
  readReferralConfig,
  readSources,
  readUserReferrals,
  saveReferralConfig,
  setShowName,
  settleDay,
  updateCampaignCode,
} from "./referralRoutes.ts";

export interface ApiServer {
  url: string;
  close(): Promise<void>;
}

const MAX_BODY_BYTES = 1_000_000;
const DEFAULT_PAGE_LIMIT = 50;
const MAX_PAGE_LIMIT = 200;
/** One address may report at most this many network impressions a minute - a card every two seconds. */
const SPONSORED_IMPRESSIONS_PER_MINUTE = 30;
/** Site reads per address per minute: a person fixing a typo a few times, not a crawler. */
const SITE_INFO_PER_MINUTE = 8;

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): void {
  res.writeHead(status, { "content-type": "application/json", ...extra });
  res.end(JSON.stringify(body));
}

/**
 * Shared-secret comparison without a timing signal.
 *
 * Mirrors `constantTimeEquals` in `billing.ts`: `timingSafeEqual` throws on a length
 * mismatch, so lengths are compared first and a mismatch is a plain false.
 */
function agentTokenEquals(offered: string, secret: string): boolean {
  const left = Buffer.from(offered, "utf8");
  const right = Buffer.from(secret, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * Advertiser refusals to status codes.
 *
 * `not-found` covers both "no such campaign" and "not yours" on purpose - distinguishing
 * them tells a competitor whether an id exists.
 */
const ADVERTISER_STATUS: Record<AdvertiserError, number> = {
  "no-advertiser": 404,
  "already-advertiser": 409,
  suspended: 403,
  "not-found": 404,
  "insufficient-funds": 402,
  "no-approved-creative": 409,
  "invalid-state": 409,
  "exceeds-unspent": 409,
  "budget-limit": 409,
};

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > MAX_BODY_BYTES) throw new Error("body too large");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function pageFrom(url: URL): { limit: number; cursor: string | null } {
  const raw = Number(url.searchParams.get("limit") ?? String(DEFAULT_PAGE_LIMIT));
  const limit = Number.isInteger(raw) ? Math.max(1, Math.min(raw, MAX_PAGE_LIMIT)) : DEFAULT_PAGE_LIMIT;
  return { limit, cursor: url.searchParams.get("cursor") };
}

/**
 * `?days=` for the two reporting endpoints.
 *
 * A missing, non-numeric, or out-of-range value falls back to the default rather than
 * failing: a chart that refuses to render because a query string was fat-fingered is
 * worse than a chart showing the usual window. The handlers clamp again on their own -
 * this is the transport's answer, not the rule.
 */
function daysFrom(url: URL, fallback: number): number {
  const raw = Number(url.searchParams.get("days") ?? "");
  if (!Number.isInteger(raw) || raw < 1) return fallback;
  return Math.min(raw, 365);
}

/**
 * Payout refusals to status codes.
 *
 * `not-eligible` is a 409 rather than a 403: nothing about the caller is forbidden, the
 * account simply is not in a state that allows the request yet, and `GET /v1/payouts`
 * says exactly which rule it failed.
 */
const PAYOUT_STATUS: Record<PayoutError, number> = {
  "not-eligible": 409,
  "insufficient-funds": 402,
  "invalid-amount": 400,
  "not-found": 404,
  "invalid-state": 409,
};

const ADMIN_LEDGER = /^\/v1\/admin\/users\/([^/]+)\/ledger$/;
const ADMIN_ADJUST = /^\/v1\/admin\/users\/([^/]+)\/adjust$/;
const REPORT_STATUSES: ReadonlySet<string> = new Set(["open", "triaged", "closed"]);
const WITHDRAWAL_STATUSES: ReadonlySet<string> = new Set([
  "requested",
  "approved",
  "paid",
  "rejected",
  "failed",
  "cancelled",
  "returned",
]);

/** Node gives a repeated header as an array; a signature header must be one value. */
function firstHeader(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export interface ApiOptions {
  adNetworks?: AdNetworkRuntime;
  /** Admin user search and actions, and email campaigns (`adminConsole.ts`). Answered before the main router. */
  adminConsole?: Pick<import("./adminConsole.ts").AdminConsoleOptions, "console" | "sendTest">;
  /** Admin analytics and per-model figures from summary tables (`adminInsights.ts`). Answered before the main router. */
  adminInsights?: import("./adminInsights.ts").AdminInsightsStore;
  tagflow?: { modelMetadata?: boolean; priority?: import("./requestPriority.ts").RequestPriority; apiKey?: string; fetchImpl?: typeof fetch; country?: (request: Request) => string | undefined; network?: (request: Request) => { asn?: number | null; org?: string | null } | null | undefined; workerSecrets?: WorkerSecrets; rateLimitWaitsMs?: readonly number[]; fallback?: boolean; identity?: AccountIdentity; emailProof?: import("./accountEmailProof.ts").AccountEmailProof; timeouts?: Partial<{ firstMs: number; idleMs: number; maxMs: number }>; encryptionKeys?: () => readonly string[]; salesOpen?: boolean };
  websiteAnalytics?: WebsiteAnalyticsStore;
  /** Desktop feature-use totals (appUsage.ts). Absent: the editor's reports are accepted and dropped. */
  appUsage?: AppUsageStore;
  /** ADCode 3.x product analytics (productAnalytics.ts). Absent: batches are accepted and dropped. */
  productAnalytics?: ProductAnalyticsStore;
  /** Retention events and the admin Retention page (retention.ts). Absent: events are accepted and dropped. */
  retention?: RetentionStore;
  /** Model providers applying to be offered in ADCode (providerApplications.ts). */
  providerApplications?: ProviderApplicationStore;
  /** Models providers submit on /providers/models; approved in the included-AI admin (providerModels.ts). */
  providerModels?: ProviderModelStore;
  mailing?: MailingStore;
  /** Lifecycle email (lifecycleEmails.ts): the call-back unsubscribe, and Admin > Money > Emails. */
  lifecycleEmails?: { admin: LifecycleAdminStore; sendTest?: (kind: LifecycleKind, to: string, name: string | null) => Promise<SendResult> };
  mailingWebhookSecret?: () => string | undefined;
  /** Renders and sends an administrator's reply to a report (Resend, in production). */
  reportReplyMailer?: (input: { replyId: string; to: string; reportTitle: string; reportedAt: number; message: string }) => Promise<SendResult>;
  /** The status page's public subscriber lists and alert queue. */
  statusAlerts?: StatusAlertStore;
  /** Renders and sends the status page's confirmation email (Resend, from noreply@, in production). */
  statusConfirmationMailer?: (input: { email: string; confirmToken: string; models: boolean; incidents: boolean }) => Promise<SendResult>;
  port?: number;
  store?: Store;
  verifier?: TokenVerifier;
  clock?: Clock;
  ids?: IdGen;
  payments?: PaymentProvider;
  webhookSecret?: string;
  siteOrigin?: string;
  /** The fetch the site reader uses (siteInfo.ts); tests pass a fake web. */
  siteFetch?: typeof fetch;
  /**
   * The collab relay (apps/collab-relay), whose `POST /account/delete` clears shared projects and
   * published work when an account is deleted (accountDeletion.ts). Absent: that step is skipped.
   */
  relayOrigin?: () => string | undefined;
  /** Gravity sponsored answers (gravityAds.ts). Absent, or no key: every ad request is answered "no ad". */
  gravity?: Pick<GravityDeps, "apiKey" | "getAds"> & {
    /** Gravity at all; defaults to `GRAVITY_ENABLED`. Off: every request is "no ad" and Gravity is never asked. */
    readonly enabled?: boolean;
  };
  /** ADtention sponsor lines (adtentionAds.ts). Absent, or no publisher id: no line, except the test line for admins while not live. */
  adtention?: AdtentionDeps;
  /** The secret advertiser click links are signed under (advertiserClicks.ts); defaults to the Worker's own keys. */
  advertiserClickKey?: () => string;
}

/** What both transports below are: a request in, a response written. */
export type RequestHandler = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

/**
 * Every route, wired to its dependencies, with no opinion about how it is reached.
 *
 * Split from `createApiServer` so the service can also run somewhere that has no sockets
 * to listen on. On Cloudflare there is no `server.listen` - there is a `fetch` handler
 * receiving a Web `Request` - and `adapters/fetchHandler.ts` bridges to exactly this
 * function. Keeping the routing here rather than duplicating it for each transport is
 * what stops the deployed API and the tested API from drifting apart.
 */
export function createRequestHandler(options: ApiOptions = {}): RequestHandler {
  const verifier = options.verifier;
  if (verifier === undefined) throw new Error("a TokenVerifier is required");

  const store = options.store ?? createMemoryStore();
  // Claim guards and the circuit breaker (adIntegrity.ts); the in-memory one serves tests and the local server.
  const adIntegrity = store.adIntegrity ?? createMemoryAdIntegrityStore();
  const clock = options.clock ?? { now: () => Date.now() };
  const tagflow = createTagflowHandler({ store, verifier, clock, connectionKey: () => trafficKey(),
    ...(options.payments === undefined ? {} : { payments: options.payments }), ...(options.siteOrigin === undefined ? {} : { siteOrigin: options.siteOrigin }), ...options.tagflow });

  // Self-service account deletion (accountDeletion.ts). Answered before the general auth gate,
  // because a half-finished deletion (a tombstoned account) must still be able to finish.
  const deletion: AccountDeletionDeps = { store, verifier, clock,
    ...(options.payments === undefined ? {} : { payments: options.payments }),
    ...(options.tagflow?.identity === undefined ? {} : { identity: options.tagflow.identity }),
    ...(options.relayOrigin === undefined ? {} : { relay: createRelayCleaner(options.relayOrigin) }) };

  let counter = 0;
  const ids = options.ids ?? { next: (prefix: string) => `${prefix}-${++counter}-${Date.now()}` };

  const payments = options.payments;
  const webhookSecret = options.webhookSecret ?? process.env["DODO_WEBHOOK_SECRET"];
  const siteOrigin = options.siteOrigin ?? "https://adcode.bluethenics.com";
  // The key connections are hashed under (adTraffic.ts): its own secret when set, else the newest
  // ad-network key, which the Worker already holds. Never an address in the database.
  const trafficKey = (): string => process.env["AD_TRAFFIC_KEY"]?.trim() || ((options.adNetworks?.encryptionKeys ?? adNetworkEncryptionKeys)()[0] ?? "");

  /*
   * Click tracking for advertisers who report conversions (advertiserClicks.ts): their card's link
   * becomes /v1/click/<signed serve>, which records the click and sends the person on with
   * `adcclid`. Only for an advertiser with a live ingest key, so everybody else's links are exactly
   * as before; and only when a key and the migration are there.
   */
  const clickKey = clickKeySource(options.advertiserClickKey, options.adNetworks?.encryptionKeys ?? adNetworkEncryptionKeys);
  const tracksClicks = clickTrackingCache((advertiserId) => store.advertiserApi?.tracksClicks(advertiserId) ?? Promise.resolve(false), () => clock.now());
  const trackClick = (origin: string) => async (serve: { serveId: string; advertiserId: string; campaignId: string; creativeId: string; servedAt: number }): Promise<string | null> => {
    const key = clickKey();
    if (key === null || store.advertiserApi === undefined || !(await tracksClicks(serve.advertiserId))) return null;
    return trackedLink(origin, signServe(serve, key));
  };

  /**
   * The origin a caller actually reached us on.
   *
   * Creative artwork is addressed by absolute URL, and that URL has to be one the editor
   * can fetch - so it is taken from the request rather than configured. Cloudflare sets
   * `x-forwarded-proto`; a loopback host with no such header is a local run over http, and
   * guessing https there would produce asset URLs that resolve to nothing.
   */
  const requestOrigin = (req: IncomingMessage): string => {
    const host = req.headers.host;
    if (typeof host !== "string" || host === "") return siteOrigin;

    const forwarded = req.headers["x-forwarded-proto"];
    const proto =
      typeof forwarded === "string" && forwarded !== ""
        ? (forwarded.split(",")[0] ?? "https").trim()
        : /^(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(host)
          ? "http"
          : "https";

    return `${proto}://${host}`;
  };

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const path = url.pathname;
    const cors = corsHeaders(req.headers.origin);

    if (isTagflowPath(path)) {
      const controller = new AbortController();
      const closed = (): void => controller.abort();
      res.on("close", closed);
      try {
        const headers = new Headers();
        for (const [key, value] of Object.entries(req.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
        const method = req.method ?? "GET";
        const response = await tagflow(new Request(url, { method, headers, signal: controller.signal, ...(method === "GET" || method === "HEAD" ? {} : { body: await readBody(req) }) }));
        if (response === null) throw new Error("Missing Tagflow response");
        res.writeHead(response.status, Object.fromEntries(response.headers));
        const reader = response.body?.getReader();
        if (reader !== undefined) {
          try {
            for (;;) {
              const chunk = await reader.read();
              if (chunk.done) break;
              if (!res.write(chunk.value)) await once(res, "drain", { signal: controller.signal });
            }
          } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
        }
        res.end();
      } catch {
        if (!res.headersSent) send(res, 503, { error: { message: "Included AI is unavailable." } }, cors);
        else res.destroy();
      } finally { res.removeListener("close", closed); }
      return;
    }

    // Preflight is answered before authentication: a browser sends OPTIONS without the
    // Authorization header, so requiring a token here would fail every cross-origin call.
    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      res.end();
      return;
    }

    /*
     * GET /assets/:key - creative artwork.
     *
     * Unauthenticated, and it has to be: the editor fetches these through its asset cache,
     * which is a plain image fetch with no bearer token. Nothing here is secret - it is the
     * picture an advertiser is paying to show people - and the key is unguessable enough to
     * not be an enumeration surface worth defending.
     *
     * Not under `/v1`: the version prefix is the serving *contract*, and this is a file.
     */
    if (path.startsWith("/assets/") && (req.method === "GET" || req.method === "HEAD")) {
      const key = decodeURIComponent(path.slice("/assets/".length));

      // Keys are generated by `assetKey`, but this one arrived over the network. A key is a
      // filename; anything else never reaches the storage layer.
      if (!isSafeAssetKey(key)) {
        send(res, 404, { error: "not found" }, cors);
        return;
      }

      const isNetworkArtwork = key.startsWith("network_an_");
      const isCreativeProxy = key.startsWith("creative_");
      let asset;
      try {
        asset = isNetworkArtwork
          ? await readAdNetworkArtwork(store, key, options.adNetworks?.fetchImpl)
          : isCreativeProxy
            ? await readCreativeArtwork(store, key, options.adNetworks?.fetchImpl)
            : await store.getAsset(key);
      }
      catch { send(res, 503, { error: "artwork temporarily unavailable" }, cors); return; }
      if (asset === null) {
        send(res, 404, { error: "not found" }, cors);
        return;
      }

      res.writeHead(200, {
        ...cors,
        "content-type": asset.contentType,
        "content-length": String(asset.bytes.byteLength),
        // Keyed by creative id and content, so a given key's bytes never change meaning.
        // The editor caches these on disk too; this is for everything in between.
        "cache-control": isNetworkArtwork || isCreativeProxy ? "public, max-age=3600" : "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff",
      });
      res.end(req.method === "HEAD" ? undefined : Buffer.from(asset.bytes));
      return;
    }

    if (!path.startsWith("/v1/")) {
      send(res, 404, { error: "not found" }, cors);
      return;
    }

    /*
     * GET /v1/health - is the service and its database answering?
     *
     * Before authentication, and deliberately so. It exists because a Supabase project on
     * the free plan pauses after a week without activity, and a paused database means the
     * ad path returns 500s until somebody notices. A scheduled request keeps it awake - but
     * only if the request actually reaches the database, and every authenticated endpoint
     * answers 401 without touching it. So this one reads a row.
     *
     * It reads the config row, which is a single-row primary-key lookup, and reports
     * nothing about it. A boolean and a status code: an unauthenticated endpoint on a money
     * API says as little as it possibly can.
     */
    if (path === "/v1/health" && req.method === "GET") {
      try {
        await store.getConfig();
        send(res, 200, { ok: true }, cors);
      } catch {
        // 503 rather than 500: the service is up, its dependency is not, and the difference
        // is what an uptime check needs in order to page the right person.
        send(res, 503, { ok: false }, cors);
      }
      return;
    }

    if (path === "/v1/impressions" && req.method === "GET") {
      const total = await store.liveImpressions();
      send(res, 200, { total, asOf: clock.now() }, {
        ...cors,
        "cache-control": "public, max-age=15, stale-while-revalidate=15",
      });
      return;
    }

    if (path === "/v1/stats" && req.method === "GET") {
      // "Active campaigns" is quoted to advertisers as competition for the next slot, so it
      // counts what `/v1/demand` counts: campaigns that could serve, not every row marked
      // active. Three spent campaigns once read as three competitors while none could serve.
      const [stats, bids] = await Promise.all([
        store.publicStats(clock.now()),
        store.getConfig().then((config) => servableBids(store, config)),
      ]);
      send(res, 200, { ...stats, activeCampaigns: bids.length, asOf: clock.now() }, {
        ...cors,
        "cache-control": "public, max-age=60, stale-while-revalidate=30",
      });
      return;
    }

    /*
     * GET /v1/status - the public status page's data: per-model health and the incident log.
     *
     * Unauthenticated on purpose. A status page nobody can reach while signed out is useless
     * exactly when it matters, and it says only what every editor already reports
     * anonymously - daily per-model outcome counts, nothing account-shaped - plus the
     * incidents an administrator wrote to be read. Cached for a minute at the edge like the
     * other public reads, so a refresh during an incident is not a database poll.
     */
    if (path === "/v1/status" && req.method === "GET") {
      const days = Math.min(STATUS_WINDOW_DAYS, Math.max(7, daysFrom(url, STATUS_WINDOW_DAYS)));
      send(res, 200, await readStatusViewResilient({ store, clock }, days), {
        ...cors,
        "cache-control": "public, max-age=60, stale-while-revalidate=30",
      });
      return;
    }

    /*
     * GET /v1/ads/places - the desktop places an administrator turned off (adPlaces.ts).
     * Public: whether the new-chat screen may ask for a card is not about any account. A route
     * of its own because the desktop's /v1/config parser refuses unknown keys; an app from
     * before this route gets a 404 here and keeps every place on.
     */
    if (path === "/v1/ads/places" && req.method === "GET") {
      const answer: AdPlacesAnswer = { off: (await readAdSafety(store.adSafety)).placesOff };
      send(res, 200, answer, { ...cors, "cache-control": "public, max-age=60" });
      return;
    }

    /*
     * GET /v1/models/overrides - the admin panel's curation of the model list.
     *
     * Public and unauthenticated: every editor reads it on launch, before any account
     * exists, and it says nothing a model list would not. Cached at the edge for five
     * minutes, so a change in the panel reaches people within one coffee.
     */
    if (path === "/v1/models/overrides" && req.method === "GET") {
      const record = await readModelCatalog(store);
      send(res, 200, { overrides: record.overrides, updatedAt: record.updatedAt }, {
        ...cors,
        "cache-control": "public, max-age=300, stale-while-revalidate=600",
      });
      return;
    }

    // The home page's lead button (siteHome.ts): read by the page every minute, the live page when unknown.
    if (path === "/v1/site-home" && req.method === "GET") {
      send(res, 200, publicSiteHome(await readSiteHome(store.siteHome)), { ...cors, "cache-control": "public, max-age=60, stale-while-revalidate=30" });
      return;
    }

    // The first-deposit match (advertiserOffer.ts): what the site may promise, read where the webhook reads it.
    if (path === "/v1/advertiser-offer" && req.method === "GET") {
      send(res, 200, publicOffer(await readAdvertiserOffer(store.advertiserOffer), clock.now()), {
        ...cors,
        "cache-control": "public, max-age=60, stale-while-revalidate=30",
      });
      return;
    }

    /*
     * What an advertiser's own site says about it (siteInfo.ts): brand, description and logo
     * for the campaign builder, so a new advertiser does not retype or upload them. Public,
     * because the builder is used before signing in, and limited per address because it
     * fetches a page somebody else chose.
     */
    if (path === "/v1/site-info" && req.method === "GET") {
      const target = parseSiteUrl(url.searchParams.get("url"));
      if (target === null) { send(res, 400, { error: "invalid-url" }, cors); return; }
      const ip = firstHeader(req.headers["cf-connecting-ip"]) ?? firstHeader(req.headers["x-forwarded-for"])?.split(",")[0]?.trim() ?? "unknown";
      if ((await store.bumpRequestCount(`site-info-ip:${ip}`, windowStartFor(clock.now(), 60_000))) > SITE_INFO_PER_MINUTE) {
        send(res, 429, { error: "rate-limited" }, cors);
        return;
      }
      const info = await readSiteInfo(target, options.siteFetch ?? fetch);
      if (info === null) { send(res, 422, { error: "unreadable" }, { ...cors, "cache-control": "no-store" }); return; }
      send(res, 200, info, { ...cors, "cache-control": "private, max-age=600" });
      return;
    }

    if (path === "/v1/demand" && req.method === "GET") {
      const demand = await readDemand(store, clock.now());
      send(res, 200, demand, {
        ...cors,
        "cache-control": "public, max-age=60, stale-while-revalidate=30",
      });
      return;
    }

    /*
     * The payment webhook, before authentication and before the rate limiter.
     *
     * Dodo sends no bearer token - the HMAC signature over the raw body is the
     * authentication - and there is no UID to rate limit against. It is also the one
     * route that needs the body bytes exactly as sent, so it reads them itself rather
     * than going through a JSON parse first.
     */
    if (path === "/v1/webhooks/dodo" && req.method === "POST") {
      if (webhookSecret === undefined) {
        send(res, 503, { error: "webhooks not configured" }, cors);
        return;
      }

      let raw: string;
      try {
        raw = await readBody(req);
      } catch {
        send(res, 400, { error: "body too large" }, cors);
        return;
      }

      const result = await handleFundingWebhook(
        { store, clock, webhookSecret, ...(options.payments === undefined ? {} : { payments: options.payments }) },
        {
          id: firstHeader(req.headers["webhook-id"]),
          timestamp: firstHeader(req.headers["webhook-timestamp"]),
          signature: firstHeader(req.headers["webhook-signature"]),
        },
        raw,
      );

      if (result.ok) send(res, 200, { received: true, outcome: result.reason }, cors);
      else send(res, result.status, { error: result.reason }, cors);
      return;
    }

    /*
     * Published blog posts, before authentication.
     *
     * These are public by definition - they are what the marketing site renders for
     * search engines. Requiring a token would mean the site needed a service account to
     * read its own blog. Drafts are never included; that filter is in the store query,
     * not in a caller-supplied flag.
     */
    /*
     * Published releases, before authentication.
     *
     * Public for the same reason the blog is: the marketing site renders a changelog from
     * this, and the desktop client reads it to decide whether anything is worth telling
     * somebody about. Drafts are excluded in the store query rather than by a flag the
     * caller could set - an unpublished note must not be reachable by asking nicely.
     */
    if (path === "/v1/releases" && req.method === "GET") {
      const releases = await store.listReleases({ publishedOnly: true });
      send(res, 200, { releases }, cors);
      return;
    }

    if (path === "/v1/posts" && req.method === "GET") {
      const posts = await store.listPosts({ publishedOnly: true });
      send(res, 200, { posts }, cors);
      return;
    }

    const publicPost = /^\/v1\/posts\/([^/]+)$/.exec(path);
    if (publicPost !== null && req.method === "GET") {
      const post = await store.getPost(decodeURIComponent(publicPost[1] ?? ""));
      if (post === null || post.status !== "published") {
        send(res, 404, { error: "not found" }, cors);
        return;
      }
      send(res, 200, post, cors);
      return;
    }

    /*
     * The status page's email alerts, for anybody, before authentication.
     *
     * The page is plain HTML with no client script, so the form posts here and is answered with
     * a redirect to a page that says what happened; JSON callers get the same word as JSON. Every
     * valid address is told "check your inbox" whether or not anything was sent - a bounced,
     * rate-limited or already-confirmed address must not be distinguishable from a new one.
     *
     * Confirming and unsubscribing go through a page with a button, never a bare GET: mail
     * scanners open every link in an email, and would otherwise confirm or unsubscribe people.
     * The one exception is the RFC 8058 one-click POST that mail apps send for List-Unsubscribe.
     */
    // Which ad partners the sponsored-card page asks, with their shares (sponsoredNetworks.ts).
    // Public: the page has no sign-in, Zeekend's publisher key is public by design, and
    // Imprezia's never appears (its relay adds it).
    if (path === "/v1/sponsored/networks" && req.method === "GET") {
      // A network whose breaker is open (adIntegrity.ts) is not listed; a corrupt breaker row hides every network.
      const networks = await withoutPausedNetworks(adIntegrity, await sponsoredNetworks({
        adNetworks: store.adNetworks,
        ...(options.adNetworks?.encryptionKeys === undefined ? {} : { encryptionKeys: options.adNetworks.encryptionKeys }),
      }));
      send(res, 200, { networks }, { ...cors, "cache-control": "public, max-age=60" });
      return;
    }
    // A partner card the sponsored page saw counted (networkImpressions.ts), for the admin's
    // "Ads shown" and traffic split. No sign-in, as above: rate limited per address, one count per card.
    if (path === "/v1/sponsored/impression" && req.method === "POST") {
      const impressions = store.networkImpressions;
      if (impressions === undefined) { send(res, 204, null, cors); return; }
      let raw: unknown = null;
      try { raw = JSON.parse(await readBody(req)); } catch { send(res, 400, { error: "invalid-body" }, cors); return; }
      const impression = parseNetworkImpression(raw);
      if (impression === null) { send(res, 400, { error: "invalid-impression" }, cors); return; }
      const ip = firstHeader(req.headers["cf-connecting-ip"]) ?? firstHeader(req.headers["x-forwarded-for"])?.split(",")[0]?.trim() ?? "unknown";
      const minute = windowStartFor(clock.now(), 60_000);
      if ((await store.bumpRequestCount(`sponsored-ip:${ip}`, minute)) > SPONSORED_IMPRESSIONS_PER_MINUTE) {
        send(res, 429, { error: "rate-limited" }, cors);
        return;
      }
      // With card proof enforced, an Imprezia card counts only when the relay served it (adTraffic.ts):
      // anybody can post to this route, and "Ads shown" should not be theirs to raise.
      if (impression.network === "imprezia" && store.cardProofs !== undefined && (await readAdSafety(store.adSafety)).traffic.cardProof === "enforce") {
        const proof = await store.cardProofs.proof("imprezia", impression.slotId.slice(IMPREZIA_CARD_PREFIX.length)).catch(() => undefined);
        if (proof === null) { send(res, 200, { counted: false }, { ...cors, "cache-control": "no-store" }); return; }
      }
      const counted = await impressions.record(impression, clock.now()).catch(() => false);
      send(res, 200, { counted }, { ...cors, "cache-control": "no-store" });
      return;
    }

    // A click on a partner card, or on an ADtention line (networkClicks.ts), for the admin's
    // clicks and click-through beside "Seen". No sign-in, like the impression above: rate
    // limited per address, one count per card, counts only.
    if (path === "/v1/sponsored/clicks" && req.method === "POST") {
      const clicks = store.networkClicks;
      if (clicks === undefined) { send(res, 204, null, cors); return; }
      let raw: unknown = null;
      try { raw = JSON.parse(await readBody(req)); } catch { send(res, 400, { error: "invalid-body" }, cors); return; }
      const click = parseNetworkClick(raw);
      if (click === null) { send(res, 400, { error: "invalid-click" }, cors); return; }
      const ip = firstHeader(req.headers["cf-connecting-ip"]) ?? firstHeader(req.headers["x-forwarded-for"])?.split(",")[0]?.trim() ?? "unknown";
      if ((await store.bumpRequestCount(`sponsored-click-ip:${ip}`, windowStartFor(clock.now(), 60_000))) > SPONSORED_CLICKS_PER_MINUTE) {
        send(res, 429, { error: "rate-limited" }, cors);
        return;
      }
      const counted = await clicks.record(click, clock.now()).catch(() => false);
      send(res, 200, { counted }, { ...cors, "cache-control": "no-store" });
      return;
    }

    // Imprezia's SDK on the sponsored-card page, relayed with the admin's key (impreziaProxy.ts).
    if (path.startsWith("/v1/imprezia/")) {
      let body = "";
      try { if (req.method === "POST") body = await readBody(req); } catch { send(res, 413, { error: "too-large" }, cors); return; }
      const relayed = await relayImprezia({
        adNetworks: store.adNetworks,
        ...(options.adNetworks?.fetchImpl === undefined ? {} : { fetchImpl: options.adNetworks.fetchImpl }),
        ...(options.adNetworks?.encryptionKeys === undefined ? {} : { encryptionKeys: options.adNetworks.encryptionKeys }),
        bump: (bucket, windowStart) => store.bumpRequestCount(bucket, windowStart),
        now: () => clock.now(),
        // One line per ad answer, its shape only (impreziaAnswerSummary), readable with `wrangler tail`.
        log: (line) => console.log(`[imprezia] ${JSON.stringify(line)}`),
        allowedOrigins: [siteOrigin],
        // The proof each card claim is checked against (adTraffic.ts): uuids relayed, to which connection.
        ...(store.cardProofs === undefined ? {} : {
          witness: async (uuids: readonly string[], ip: string | undefined) => {
            const networkHash = connectionHash(connectionOf(ip), trafficKey());
            if (networkHash !== null) await store.cardProofs!.witness({ network: "imprezia", uuids, networkHash, at: clock.now() });
          },
        }),
      }, {
        method: req.method ?? "GET",
        path: path.slice("/v1/imprezia".length) + url.search,
        body,
        contentType: firstHeader(req.headers["content-type"]) ?? "",
        sdkVersion: firstHeader(req.headers["x-sdk-version"]),
        sdkPlatform: firstHeader(req.headers["x-sdk-platform"]),
        userAgent: firstHeader(req.headers["user-agent"]),
        ip: firstHeader(req.headers["cf-connecting-ip"]) ?? firstHeader(req.headers["x-forwarded-for"])?.split(",")[0]?.trim(),
        origin: firstHeader(req.headers.origin),
      });
      res.writeHead(relayed.status, { "content-type": relayed.contentType, "cache-control": "no-store", ...cors });
      res.end(relayed.body);
      return;
    }

    if (path === "/v1/status/subscribe" && req.method === "POST") {
      const form = (req.headers["content-type"] ?? "").includes("application/json") ? "json" : "form";
      const answer = (state: string, status = 200): void => {
        if (form === "json") { send(res, status, { state }, { ...cors, "cache-control": "no-store" }); return; }
        res.writeHead(303, { location: "/status/subscription?state=" + state, "cache-control": "no-store" });
        res.end("");
      };
      if (!options.statusAlerts) { answer("unavailable", 503); return; }
      let fields: Record<string, unknown>;
      try {
        const body = await readBody(req);
        fields = form === "json" ? JSON.parse(body) as Record<string, unknown> : Object.fromEntries(new URLSearchParams(body));
        if (typeof fields !== "object" || fields === null || Array.isArray(fields)) throw new Error("not an object");
      } catch { answer("invalid-email", 400); return; }
      const parsed = parseSubscribe(fields);
      if (!parsed.ok) { answer(parsed.error === "bot" ? "check-email" : parsed.error, parsed.error === "bot" ? 200 : 400); return; }
      // A network gets a few asks per ten minutes, and the whole form a ceiling per minute.
      const now = clock.now();
      const ip = firstHeader(req.headers["cf-connecting-ip"]) ?? firstHeader(req.headers["x-forwarded-for"])?.split(",")[0]?.trim() ?? "unknown";
      const network = createHash("sha256").update("status-subscribe:" + ip).digest("hex").slice(0, 32);
      if (await store.bumpRequestCount("status-subscribe:" + network, now - (now % 600_000)) > 5 ||
          await store.bumpRequestCount("status-subscribe-global", now - (now % 60_000)) > 60) {
        answer("busy", 429);
        return;
      }
      const asked = await options.statusAlerts.subscribe({ email: parsed.email, models: parsed.models, incidents: parsed.incidents, now });
      if (asked.send && asked.confirmToken !== null && options.statusConfirmationMailer) {
        const sent = await options.statusConfirmationMailer({ email: parsed.email, confirmToken: asked.confirmToken, models: parsed.models, incidents: parsed.incidents });
        if ("providerId" in sent) await options.statusAlerts.recordConfirmation(parsed.email, sent.providerId).catch(() => undefined);
        else console.error("Status confirmation not sent", sent.code);
      }
      answer("check-email");
      return;
    }

    if (path === "/v1/status/confirm" && req.method === "POST") {
      if (!options.statusAlerts) { send(res, 503, { error: "unavailable" }, cors); return; }
      const token = new URLSearchParams(await readBody(req).catch(() => "")).get("token") ?? "";
      const result = STATUS_TOKEN.test(token) ? await options.statusAlerts.confirm(token, clock.now()) : "invalid";
      res.writeHead(303, { location: "/status/subscription?state=" + result, "cache-control": "no-store" });
      res.end("");
      return;
    }

    if (path === "/v1/status/unsubscribe") {
      const token = url.searchParams.get("token") ?? "";
      if (req.method === "GET") {
        res.writeHead(303, { location: "/status/subscription?unsubscribe=" + encodeURIComponent(token), "cache-control": "no-store", "referrer-policy": "no-referrer" });
        res.end("");
        return;
      }
      if (req.method !== "POST") { send(res, 405, { error: "method-not-allowed" }, { ...cors, allow: "GET, POST" }); return; }
      if (!options.statusAlerts) { send(res, 503, { error: "unavailable" }, cors); return; }
      const form = new URLSearchParams(await readBody(req).catch(() => ""));
      const chosen = STATUS_TOKEN.test(token) ? token : form.get("token") ?? "";
      const done = STATUS_TOKEN.test(chosen) && await options.statusAlerts.unsubscribe(chosen, clock.now());
      if (form.get("List-Unsubscribe") === "One-Click") {
        res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
        res.end("");
        return;
      }
      res.writeHead(303, { location: "/status/subscription?state=" + (done ? "unsubscribed" : "invalid"), "cache-control": "no-store" });
      res.end("");
      return;
    }

    if (path === "/v1/email/unsubscribe") {
      const token = url.searchParams.get("token") ?? "";
      if (!UNSUBSCRIBE_TOKEN.test(token)) { send(res, 400, { error: "invalid-link" }, cors); return; }
      // An advertiser call-back or weekly report: stops those, never receipts or payment notices.
      if (url.searchParams.get("topic") === "advertiser") {
        if (!options.lifecycleEmails) { send(res, 503, { error: "mailing-unavailable" }, cors); return; }
        const page = {
          "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer",
          "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
          "x-robots-tag": "noindex, nofollow",
        };
        const stops = { label: "Stops", value: "Advertiser tips, reminders and weekly results" };
        const keeps = { label: "Still sent", value: "Receipts, payment notices and campaign status" };
        if (req.method === "GET") {
          res.writeHead(200, page);
          res.end(doneCardDocument({ tone: "info", title: "Stop advertiser updates?", rows: [stops, keeps], notes: ["If you didn't follow a link from an ADCode email, close this tab."], action: { kind: "post", label: "Stop these emails", action: "?token=" + token + "&topic=advertiser" } }));
        } else if (req.method === "POST") {
          const form = new URLSearchParams(await readBody(req));
          await options.lifecycleEmails.admin.unsubscribe(token, clock.now());
          if (form.get("List-Unsubscribe") === "One-Click") {
            res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
            res.end("");
            return;
          }
          res.writeHead(200, page);
          res.end(doneCardDocument({ title: "Advertiser updates are off", rows: [{ label: "Stopped", value: stops.value }, keeps], notes: ["Your campaigns keep running exactly as they are."], action: { kind: "link", label: "Open your portal", href: "/portal" } }));
        } else { send(res, 405, { error: "method-not-allowed" }, { ...cors, allow: "GET, POST" }); }
        return;
      }
      if (!options.mailing) { send(res, 503, { error: "mailing-unavailable" }, cors); return; }
      const htmlHeaders = {
        "content-type": "text/html; charset=utf-8", "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
        "x-robots-tag": "noindex, nofollow",
      };
      // The shared success card (doneCard.ts): the same design as every other ADCode "done" page.
      const shell = (content: DoneCardContent) => doneCardDocument(content);
      const kept = { label: "Your account", value: "Unchanged" };
      const back = { kind: "link" as const, label: "Return to ADCode", href: "/dashboard#email-preferences" };
      // A status or model email's link stops that kind of email and nothing else; every other link stops all updates.
      const statusOnly = url.searchParams.get("topic") === "status";
      const modelsOnly = url.searchParams.get("topic") === "models";
      if (req.method === "GET") {
        res.writeHead(200, htmlHeaders);
        res.end(modelsOnly
          ? shell({ tone: "info", title: "Stop model emails?", rows: [{ label: "Stops", value: "News about free models and how they perform" }, kept], notes: ["If you didn't follow a link from an ADCode email, close this tab."], action: { kind: "post", label: "Stop model emails", action: "?token=" + token + "&topic=models" } })
          : statusOnly
          ? shell({ tone: "info", title: "Stop status emails?", rows: [{ label: "Stops", value: "Outage and recovery alerts for free AI" }, kept], notes: ["If you didn't follow a link from an ADCode email, close this tab."], action: { kind: "post", label: "Stop status emails", action: "?token=" + token + "&topic=status" } })
          : shell({ tone: "info", title: "Make room in your inbox", rows: [{ label: "Stops", value: "Product updates and project reminders" }, kept], notes: ["If you didn't follow a link from an ADCode email, close this tab."], action: { kind: "post", label: "Unsubscribe", action: "?token=" + token } }));
      } else if (req.method === "POST" && modelsOnly) {
        const form = new URLSearchParams(await readBody(req));
        await options.mailing.unsubscribeModels(token, clock.now());
        if (form.get("List-Unsubscribe") === "One-Click") {
          res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
          res.end("");
          return;
        }
        res.writeHead(200, htmlHeaders);
        res.end(shell({ title: "Model emails are off", rows: [{ label: "Stopped", value: "Model news and performance emails" }, kept], notes: ["You can turn them back on in your account whenever you like."], action: back, secondary: { label: "See how each model is doing", href: "/status" } }));
      } else if (req.method === "POST" && statusOnly) {
        const form = new URLSearchParams(await readBody(req));
        await options.mailing.unsubscribeStatus(token, clock.now());
        if (form.get("List-Unsubscribe") === "One-Click") {
          res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
          res.end("");
          return;
        }
        res.writeHead(200, htmlHeaders);
        res.end(shell({ title: "Status emails are off", rows: [{ label: "Stopped", value: "Outage and recovery alerts" }, { label: "Live status", value: "adcode.bluethenics.com/status" }], notes: ["You can turn them back on in your account whenever you like."], action: back, secondary: { label: "See live status", href: "/status" } }));
      } else if (req.method === "POST") {
        const form = new URLSearchParams(await readBody(req));
        await options.mailing.unsubscribe(token, clock.now());
        if (form.get("List-Unsubscribe") === "One-Click") {
          res.writeHead(200, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" });
          res.end("");
          return;
        }
        res.writeHead(200, htmlHeaders);
        res.end(shell({ title: "You’re unsubscribed", rows: [{ label: "Stopped", value: "Product updates and project reminders" }, kept], notes: ["You can change this in your account whenever you like."], action: back }));
      } else { send(res, 405, { error: "method-not-allowed" }, { ...cors, allow: "GET, POST" }); }
      return;
    }
    if (path === "/v1/email/webhook" && req.method === "POST") {
      const secret = options.mailingWebhookSecret?.();
      if (!options.mailing || !secret) { send(res, 503, { error: "mailing-unavailable" }, cors); return; }
      const raw = await readBody(req);
      if (Buffer.byteLength(raw) > 200_000 || !verifyMailingWebhook(raw, {
        "svix-id": firstHeader(req.headers["svix-id"]),
        "svix-timestamp": firstHeader(req.headers["svix-timestamp"]),
        "svix-signature": firstHeader(req.headers["svix-signature"]),
      }, secret, clock.now())) { send(res, 400, { error: "invalid-signature" }, cors); return; }
      let event: unknown;
      try { event = JSON.parse(raw); } catch { send(res, 400, { error: "malformed-event" }, cors); return; }
      const record = event as { type?: unknown; data?: { email_id?: unknown } };
      if (typeof record?.type !== "string" || typeof record.data?.email_id !== "string") {
        send(res, 400, { error: "malformed-event" }, cors); return;
      }
      await options.mailing.event(firstHeader(req.headers["svix-id"])!, record.type, record.data.email_id, clock.now());
      send(res, 200, { received: true }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/account/deletion" && req.method === "GET") {
      const result = await readDeletionPreview(deletion, req.headers.authorization);
      send(res, result.status, result.body, { ...cors, "cache-control": "no-store", ...result.headers });
      return;
    }
    if (path === "/v1/account/delete" && req.method === "POST") {
      let raw: unknown = null;
      try { raw = JSON.parse(await readBody(req)); } catch { send(res, 400, { error: "malformed body" }, cors); return; }
      const result = await deleteAccount(deletion, req.headers.authorization, raw);
      send(res, result.status, result.body, { ...cors, "cache-control": "no-store", ...result.headers });
      return;
    }

    const jsonBodyOr400 = async (): Promise<unknown | undefined> => {
      try {
        return JSON.parse(await readBody(req)) as unknown;
      } catch {
        send(res, 400, { error: "malformed body" }, cors);
        return undefined;
      }
    };

    /*
     * A release note drafted by a tool.
     *
     * Guarded by a shared secret rather than a user account, because the caller is a script
     * in a release pipeline. It can only ever create a draft - `handleDraftRelease` forces
     * that regardless of what is posted - so the worst a leaked token buys is an unpublished
     * note in the admin panel that a person then reads and deletes.
     */
    if (path === "/v1/releases/draft" && req.method === "POST") {
      const secret = process.env["ADCODE_AGENT_TOKEN"];
      const offered = (req.headers["authorization"] ?? "").toString().replace(/^Bearer /i, "");

      if (secret === undefined || secret.length === 0 || !agentTokenEquals(offered, secret)) {
        send(res, 401, { error: "unauthorized" }, cors);
        return;
      }

      const raw = await jsonBodyOr400();
      if (raw === undefined) return;

      const input = parseRelease(raw);
      if (input === null) {
        send(res, 400, { error: "malformed release" }, cors);
        return;
      }

      send(res, 200, await handleDraftRelease({ store, clock }, input), cors);
      return;
    }

    /* ── Model provider applications: public, one form, no account ───── */
    if (path === "/v1/provider-applications" && req.method === "POST") {
      if (req.headers.origin !== siteOrigin) { send(res, 403, { error: "origin" }, cors); return; }
      if (!options.providerApplications) { send(res, 503, { error: "Applications are closed for a moment. Email us instead." }, cors); return; }
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const parsed = parseProviderApplication(raw);
      // A filled honeypot is answered as accepted, so the script has no reason to try again.
      if (!parsed.ok && parsed.bot) { send(res, 200, { ok: true }, cors); return; }
      if (!parsed.ok) { send(res, 400, { error: parsed.error }, cors); return; }
      const minute = Math.floor(clock.now() / 60000) * 60000;
      if (await store.bumpRequestCount("provider-applications-global", minute) > 20) { send(res, 429, { error: "Too many applications right now. Try again in a minute." }, { ...cors, "retry-after": "60" }); return; }
      await options.providerApplications.add({ ...parsed.value, id: crypto.randomUUID(), status: "new", note: "", receivedAt: clock.now() });
      send(res, 200, { ok: true }, cors);
      return;
    }

    /* ── Provider model submissions: public, approved by an administrator before going live ── */
    if (path === "/v1/provider-models" && req.method === "POST") {
      if (req.headers.origin !== siteOrigin) { send(res, 403, { error: "origin" }, cors); return; }
      const keys = adNetworkEncryptionKeys();
      if (!options.providerModels || keys.length === 0) { send(res, 503, { error: "Submissions are closed for a moment. Use the application form instead." }, cors); return; }
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const parsed = parseProviderModels(raw);
      if (!parsed.ok && parsed.bot) { send(res, 200, { ok: true }, cors); return; }
      if (!parsed.ok) { send(res, 400, { error: parsed.error }, cors); return; }
      const minute = Math.floor(clock.now() / 60000) * 60000;
      if (await store.bumpRequestCount("provider-models-global", minute) > 10) { send(res, 429, { error: "Too many submissions right now. Try again in a minute." }, { ...cors, "retry-after": "60" }); return; }
      const id = crypto.randomUUID();
      // Encrypted before it is stored, bound to this submission: the database never holds the key itself.
      const encrypted = encryptAdNetworkKey(submissionKeyId(id), parsed.apiKey, keys[0]!);
      await options.providerModels.add({ ...parsed.value, id, status: "pending", note: "", receivedAt: clock.now(), keyHint: keyHint(parsed.apiKey), hasKey: true, decidedAt: null, decidedBy: "", providerId: "" }, encrypted);
      send(res, 200, { ok: true, id }, cors);
      return;
    }

    // ADCode 3.x's server sends its product analytics here without an account (PostHog's
    // batch shape, `/batch/` appended to the configured host); only aggregates are kept.
    if ((path === "/v1/product/batch/" || path === "/v1/product/batch") && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const batch = parseProductBatch(raw, clock.now());
      // 400 tells the app to drop the batch rather than retry it.
      if (batch === null) { send(res, 400, { error: "malformed batch" }, cors); return; }
      const minute = Math.floor(clock.now() / 60000) * 60000;
      const install = batchInstall(batch);
      if (await store.bumpRequestCount("product-events-global", minute) > 3000 ||
          (install !== null && await store.bumpRequestCount(`product-events:${install}`, minute) > 30)) {
        send(res, 429, { error: "rate-limited" }, { ...cors, "retry-after": "60" }); return;
      }
      if (options.productAnalytics && batch.rows.length > 0) await options.productAnalytics.record(batch);
      send(res, 200, { status: 1 }, { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/website-events" && req.method === "POST") {
      // Public collection, but browser submissions must come from the configured site.
      if (req.headers.origin !== siteOrigin) {
        send(res, 403, { error: "origin" }, cors);
        return;
      }
      if (!options.websiteAnalytics) { send(res, 503, { error: "analytics-unavailable" }, cors); return; }
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      // A crawler or a scripted browser that clicked through the consent banner is not a
      // visitor. Answered as accepted so it has no reason to retry, and stored nowhere.
      const agent = req.headers["user-agent"];
      if (isAutomatedAgent(Array.isArray(agent) ? agent[0] : agent)) { send(res, 200, { accepted: 0 }, { ...cors, "cache-control": "no-store" }); return; }
      const events = parseWebsiteEvents(raw, clock.now());
      if (!events) { send(res, 400, { error: "malformed events" }, cors); return; }
      // A shared, persistent ceiling bounds anonymous writes even if session IDs rotate.
      const minute = Math.floor(clock.now() / 60000) * 60000;
      if (await store.bumpRequestCount("website-analytics-global", minute) > 600 ||
          await store.bumpRequestCount(`website-session:${events[0]!.session}`, minute) > 30) {
        send(res, 429, { error: "rate-limited" }, { ...cors, "retry-after": "60" }); return;
      }
      if (events.some(e => e.session !== events[0]!.session)) { send(res, 400, { error: "mixed sessions" }, cors); return; }
      // Where the visitor is, as the edge saw it (regions.ts): never a field the browser could fill.
      const country = edgeCountry(req) ?? "";
      await options.websiteAnalytics.append(events.map((event) => ({ ...event, country })));
      send(res, 200, { accepted: events.length }, { ...cors, "cache-control": "no-store" });
      return;
    }

    const referralDeps = { store, clock, siteOrigin };

    /** Invites live in tables of their own; when they cannot answer, only they say so. */
    const referralsUnavailable = (error: unknown): boolean => {
      if (!(error instanceof ReferralsUnavailable)) return false;
      send(res, 503, { error: "referrals-unavailable" }, cors);
      return true;
    };

    /*
     * GET /v1/invite/:code - what an invite page shows: whether the code is live, and the
     * inviter's first name if they let it be shown. Public, because the person reading the
     * page has no account yet; cached, because a post can send a crowd to one link. One
     * shared ceiling bounds anyone walking the code space - 600 lookups a minute would take
     * longer than the universe has left to try every seven-character code.
     */
    const inviteLookup = /^\/v1\/invite\/([^/]+)$/.exec(path);
    if (inviteLookup !== null && req.method === "GET") {
      try {
        const minute = Math.floor(clock.now() / 60_000) * 60_000;
        if ((await store.bumpRequestCount("invite-lookup", minute)) > 600) {
          send(res, 429, { error: "rate-limited" }, { ...cors, "retry-after": "60" });
          return;
        }
        const raw = decodeURIComponent(inviteLookup[1] ?? "");
        send(res, 200, await lookupInvite(referralDeps, raw), { ...cors, "cache-control": "public, max-age=300" });
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    /*
     * Authentication and the serving config go out together: neither depends on the
     * other, and each costs a full database round trip. Serve has to fit inside the
     * editor's 3,000ms timeout and was measured at ~5,000ms with every read
     * sequential, so each spared round trip is ~500ms back.
     *
     * The ordering guarantees are unchanged: the rate counter is still per verified
     * UID (it runs after this), and still gates every endpoint below.
     */
    const [auth, config] = await Promise.all([
      authenticate({ store, verifier, clock }, req.headers.authorization),
      store.getConfig(),
    ]);
    if (!auth.ok) {
      // A ban is 403 rather than 401: the credentials are fine, the answer is still no,
      // and a client that retries auth on a 401 would loop forever. Every route below this
      // line - AI, the wallet, earning, converting, withdrawing, invites, reports, /v1/me -
      // is refused here, before routing, so none can forget to ask (accountBan.ts).
      if (auth.failure === "account-banned") send(res, 403, bannedBody(auth.until), { ...cors, ...BANNED_HEADERS });
      else if (auth.failure === "account-deleted") send(res, 410, { error: "account-deleted" }, cors);
      else send(res, 401, { error: auth.failure }, cors);
      return;
    }

    // Spec §9. Applied after authentication so the counter is per verified UID rather
    // than per connection, and before any routing so no endpoint can be exempted by
    // accident.
    if (!(await checkRate(store, config, auth.uid, clock.now()))) {
      res.writeHead(429, {
        "content-type": "application/json",
        "retry-after": String(Math.ceil(config.rateWindowMs / 1000)),
        ...cors,
      });
      res.end(JSON.stringify({ error: "rate-limited" }));
      return;
    }

    /** Reads and parses a JSON body, answering 400 itself if it cannot. */

    /*
     * Who the caller is, as this service sees them.
     *
     * The browser cannot work out `isAdmin` for itself. It used to try: the web app read
     * a Firebase custom claim called `admin`, which was correct until administrators
     * moved into a table (see `auth.ts`) and nothing has written that claim since. The
     * result was an admin who could reach every admin endpoint and never saw the link to
     * them, because the client had quietly decided they were not one.
     *
     * So the server says. It already computes this on every single request; this endpoint
     * only returns what `authenticate` worked out a few lines above, and the admin gate
     * below still re-checks it. A client that lies to itself about this reaches endpoints
     * that refuse it anyway.
     */
    if (path === "/v1/email-preferences" && (req.method === "GET" || req.method === "PATCH")) {
      if (!options.mailing) { send(res, 503, { error: "mailing-unavailable" }, cors); return; }
      if (req.method === "PATCH") {
        const raw = await jsonBodyOr400();
        if (raw === undefined) return;
        // Any of the choices: ADCode updates (`subscribed`), status updates and model emails are separate yeses.
        const fields = raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : null;
        const keys = fields === null ? [] : Object.keys(fields);
        if (fields === null || keys.length === 0 || keys.some((key) => key !== "subscribed" && key !== "statusUpdates" && key !== "modelUpdates") ||
            keys.some((key) => typeof fields[key] !== "boolean")) {
          send(res, 400, { error: "malformed-preferences" }, cors); return;
        }
        const prefs = await options.mailing.preferences(auth.uid);
        if (!prefs.eligible) { send(res, 409, { error: "verified-email-required" }, cors); return; }
        // Consent first: turning updates off records an unsubscribe, which a status yes in the same
        // save then lifts again for the status emails it asked for.
        if (typeof fields["subscribed"] === "boolean") await options.mailing.consent(auth.uid, fields["subscribed"], clock.now());
        const statusUpdates = typeof fields["statusUpdates"] === "boolean" ? fields["statusUpdates"] : fields["subscribed"] === false && prefs.statusUpdates ? true : null;
        if (statusUpdates !== null) await options.mailing.setStatusUpdates(auth.uid, statusUpdates, clock.now());
        const modelUpdates = typeof fields["modelUpdates"] === "boolean" ? fields["modelUpdates"] : fields["subscribed"] === false && prefs.modelUpdates ? true : null;
        if (modelUpdates !== null) await options.mailing.setModelUpdates(auth.uid, modelUpdates, clock.now());
      }
      await options.mailing.touch(auth.uid, clock.now());
      send(res, 200, await options.mailing.preferences(auth.uid), { ...cors, "cache-control": "no-store" });
      return;
    }
    /*
     * Gravity's card under an AI reply (gravityAds.ts). The editor asks the moment it sends a
     * message to the model, and never waits on this before the answer streams. Signed in only,
     * and paced per account, so nobody else can spend the key.
     */
    if (path === "/v1/gravity/ads" && req.method === "POST") {
      // Turned off (gravityAds.ts): "no ad" at once, so the app moves on to the other networks.
      if (!(options.gravity?.enabled ?? GRAVITY_ENABLED)) { send(res, 200, { ads: [] }, { ...cors, "cache-control": "no-store" }); return; }
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parseGravityAdInput(raw);
      if (input === null) { send(res, 400, { error: "invalid-ad-request" }, cors); return; }
      if ((await store.bumpRequestCount(`gravity:${auth.uid}`, windowStartFor(clock.now(), 60_000))) > GRAVITY_REQUESTS_PER_MINUTE) {
        send(res, 429, { error: "rate-limited" }, cors);
        return;
      }
      // Staff get Gravity's unbilled test ads, never a billable view (gravityAds.ts).
      const production = GRAVITY_PRODUCTION && !auth.isAdmin;
      const outcome = await requestGravityAds({
        apiKey: options.gravity?.apiKey ?? (() => undefined),
        ...(options.gravity?.getAds === undefined ? {} : { getAds: options.gravity.getAds }),
        production,
        hashUid: async (uid) => createHash("sha256").update("gravity-user:" + uid).digest("hex").slice(0, 32),
      }, input, { uid: auth.uid, ip: firstHeader(req.headers["cf-connecting-ip"]), userAgent: firstHeader(req.headers["user-agent"]) });
      // One line per request, its shape only, readable with `wrangler tail`.
      console.log(`[gravity] ${JSON.stringify({ surface: input.surface, test: !production, status: outcome.status, ads: outcome.ads.length })}`);
      send(res, 200, { ads: outcome.ads }, { ...cors, "cache-control": "no-store" });
      return;
    }
    /*
     * ADtention's line in the chat's working row (adtentionAds.ts). The app sends only a
     * category it chose on the person's machine. Signed in only and paced per account. An
     * administrator always gets the test line and ADtention is never called for them.
     */
    if (path === "/v1/adtention/line" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parseAdtentionLineInput(raw);
      if (input === null) { send(res, 400, { error: "invalid-line-request" }, cors); return; }
      if ((await store.bumpRequestCount(`adtention:${auth.uid}`, windowStartFor(clock.now(), 60_000))) > ADTENTION_REQUESTS_PER_MINUTE) {
        send(res, 429, { error: "rate-limited" }, cors);
        return;
      }
      // Staff never get a real, billable line: an administrator gets the test line (adtentionAds.ts).
      const adtention = options.adtention ?? { publisherId: () => undefined };
      const outcome = await requestAdtentionLine({ ...adtention, live: (adtention.live ?? ADTENTION_LIVE) && !auth.isAdmin }, input, { isAdmin: auth.isAdmin });
      // A real served line is counted for the admin here, where it was served, never from a report.
      if (outcome.line !== null && !outcome.line.test) {
        await store.networkImpressions?.record({ slotId: adtentionCardId(outcome.line.impressionId), network: "adtention", layout: "working" }, clock.now()).catch(() => false);
      }
      console.log(`[adtention] ${JSON.stringify({ surface: input.surface, category: input.category, status: outcome.status })}`);
      send(res, 200, { line: outcome.line }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/me" && req.method === "GET") {
      if (options.mailing) await options.mailing.touch(auth.uid, clock.now()).catch(() => { console.error("Mailing return tracking unavailable"); });
      send(res, 200, { uid: auth.uid, isAdmin: auth.isAdmin }, cors);
      return;
    }

    /*
     * One gate for the whole admin surface, ahead of every admin route.
     *
     * A per-route check is a check someone forgets when adding the next route. Matching
     * on the path prefix means a new /v1/admin/* endpoint is guarded before it is
     * written, not after somebody notices.
     */
    if (path.startsWith("/v1/admin/") && !auth.isAdmin) {
      send(res, 403, { error: "not-admin" }, cors);
      return;
    }

    const payoutDeps = { store, clock, ids };

    /** Unwraps a payout Outcome onto the wire. Same shape as `settle`, different map. */
    const settlePayout = <T,>(result: PayoutOutcome<T>): void => {
      if (result.ok) send(res, 200, result.value, cors);
      else send(res, PAYOUT_STATUS[result.error], { error: result.error }, cors);
    };

    if (path === "/v1/admin/provider-applications" && req.method === "GET") {
      if (!options.providerApplications) { send(res, 503, { error: "applications-unavailable" }, cors); return; }
      send(res, 200, { applications: await options.providerApplications.list(200) }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/admin/provider-applications/status" && req.method === "POST") {
      if (!options.providerApplications) { send(res, 503, { error: "applications-unavailable" }, cors); return; }
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = raw as { id?: unknown; status?: unknown; note?: unknown };
      if (typeof body.id !== "string" || !/^[0-9a-f-]{36}$/.test(body.id) || !isApplicationStatus(body.status)) { send(res, 400, { error: "malformed" }, cors); return; }
      const note = typeof body.note === "string" ? body.note.slice(0, 1000) : "";
      send(res, (await options.providerApplications.setStatus(body.id, body.status, note)) ? 200 : 404, { ok: true }, cors);
      return;
    }

    if (path === "/v1/admin/app-usage" && req.method === "GET") {
      if (!options.appUsage) { send(res, 503, { error: "usage-unavailable" }, cors); return; }
      const days = Math.min(90, daysFrom(url, 30));
      const endDay = utcDay(clock.now() + 86_400_000), startDay = utcDay(clock.now() - (days - 1) * 86_400_000);
      send(res, 200, summarizeAppUsage(await options.appUsage.read(startDay, endDay), startDay, endDay), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/product-usage" && req.method === "GET") {
      const analytics = options.productAnalytics;
      if (!analytics) { send(res, 503, { error: "usage-unavailable" }, cors); return; }
      const days = Math.min(365, daysFrom(url, 30));
      const endDay = utcDay(clock.now() + 86_400_000), startDay = utcDay(clock.now() - (days - 1) * 86_400_000);
      const [rows, installs] = await Promise.all([analytics.readUsage(startDay, endDay), analytics.readInstalls(startDay, endDay)]);
      send(res, 200, summarizeProductUsage(rows, installs, startDay, endDay), { ...cors, "cache-control": "no-store" });
      return;
    }

    /* ── Retention: cohorts, the drop-off funnel, churned users, friction ── */
    if (path.startsWith("/v1/admin/retention")) {
      const retention = options.retention;
      if (!retention) { send(res, 503, { error: "retention-unavailable" }, cors); return; }
      const noStore = { ...cors, "cache-control": "no-store" };
      if (path === "/v1/admin/retention" && req.method === "GET") {
        const silentDays = silentDaysFrom(url);
        let summary = await retention.summary(silentDays);
        // Never built, or the hourly job has stopped: build it now rather than show nothing.
        if (summary === null || clock.now() - summary.builtAt > SUMMARY_STALE_MS) {
          await retention.refresh(clock.now());
          summary = await retention.summary(silentDays);
        }
        send(res, 200, summary ?? { error: "retention-empty" }, noStore);
        return;
      }
      if (path === "/v1/admin/retention/refresh" && req.method === "POST") {
        await retention.refresh(clock.now());
        send(res, 200, await retention.summary(silentDaysFrom(url)), noStore);
        return;
      }
      if (path === "/v1/admin/retention/churned" && req.method === "GET") {
        const offset = Math.max(0, Math.min(100_000, Math.floor(Number(url.searchParams.get("offset")) || 0)));
        const limit = Math.max(1, Math.min(200, Math.floor(Number(url.searchParams.get("limit")) || 50)));
        send(res, 200, await retention.churned({ now: clock.now(), silentDays: silentDaysFrom(url), reason: reasonFrom(url), offset, limit }), noStore);
        return;
      }
      if (path === "/v1/admin/retention/user" && req.method === "GET") {
        const uid = url.searchParams.get("uid") ?? "";
        if (!UID.test(uid)) { send(res, 400, { error: "malformed uid" }, cors); return; }
        const timeline = await retention.timeline(uid);
        send(res, timeline.user === null ? 404 : 200, timeline, noStore);
        return;
      }
      send(res, 404, { error: "not found" }, cors);
      return;
    }

    if (path === "/v1/admin/website-analytics" && req.method === "GET") {
      if (!options.websiteAnalytics) { send(res, 503, { error: "analytics-unavailable" }, cors); return; }
      const days = Math.min(90, daysFrom(url, 30));
      const end = Math.floor(clock.now() / 86400000) * 86400000 + 86400000;
      const start = end - days * 86400000;
      const now = clock.now();
      const baselineEnd = now + 1 - 86400000, baselineStart = start - 86400000;
      const baselineAvailable = baselineStart >= now - 90 * 86400000;
      const [result, baseline] = await Promise.all([
        options.websiteAnalytics.read(start, now + 1),
        baselineAvailable ? options.websiteAnalytics.read(baselineStart, baselineEnd).catch(() => null) : Promise.resolve(null),
      ]);
      const previous = baseline === null ? null : summarizeWebsiteEvents(baseline.events, baselineStart, baselineEnd, baseline.truncated);
      send(res, 200, { ...summarizeWebsiteEvents(result.events, start, end, result.truncated), dayComparison: {
        asOf: baselineEnd,
        reason: result.truncated || baseline?.truncated ? "partial-data" : !baselineAvailable ? "retention-limit" : baseline === null ? "unavailable" : null,
        previous: result.truncated || previous?.truncated ? null : previous === null ? null : {
          pageViews: previous.pageViews, sessions: previous.sessions, installSessions: previous.installSessions, errorCount: previous.errorCount,
        },
      } }, { ...cors, "cache-control": "no-store" });
      return;
    }

    /* ── Admin: invites ─────────────────────────────────────────────── */

    if (path === "/v1/admin/sources" && req.method === "GET") {
      const raw = url.searchParams.get("days");
      const days = raw === "0" ? 0 : Math.min(365, daysFrom(url, 30));
      try {
        await store.writeAudit({ adminUid: auth.uid, action: "read-sources", subjectUid: "*", at: clock.now() });
        send(res, 200, await readSources({ ...referralDeps, websiteAnalytics: options.websiteAnalytics }, days), { ...cors, "cache-control": "no-store" });
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    if (path === "/v1/admin/ref-codes" && (req.method === "GET" || req.method === "POST")) {
      try {
        if (req.method === "GET") {
          send(res, 200, await listCampaignCodes(referralDeps), cors);
          return;
        }
        const raw = await jsonBodyOr400();
        if (raw === undefined) return;
        const input = parseNewCampaignCode(raw);
        if (input === null) {
          send(res, 400, { error: "malformed code" }, cors);
          return;
        }
        const created = await createCampaignCode(referralDeps, input);
        await store.writeAudit({ adminUid: auth.uid, action: "create-ref-code", subjectUid: input.code, at: clock.now() });
        if (created === null) send(res, 409, { error: "code-taken" }, cors);
        else send(res, 200, created, cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    const refCodeEdit = /^\/v1\/admin\/ref-codes\/([^/]+)$/.exec(path);
    if (refCodeEdit !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const patch = parseCodePatch(raw);
      if (patch === null) {
        send(res, 400, { error: "malformed change" }, cors);
        return;
      }
      try {
        const updated = await updateCampaignCode(referralDeps, decodeURIComponent(refCodeEdit[1] ?? ""), patch);
        if (updated === null) send(res, 404, { error: "not-found" }, cors);
        else send(res, 200, updated, cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    if (path === "/v1/admin/referral-config" && (req.method === "GET" || req.method === "POST")) {
      try {
        if (req.method === "GET") {
          send(res, 200, await readReferralConfig(referralDeps), cors);
          return;
        }
        const raw = await jsonBodyOr400();
        if (raw === undefined) return;
        const config = parseReferralConfig(raw);
        if (config === null) {
          send(res, 400, { error: "malformed config" }, cors);
          return;
        }
        send(res, 200, await saveReferralConfig(referralDeps, auth.uid, config), cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    if (path === "/v1/admin/referrals/settle" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const day = parseSettleDay(raw, clock.now());
      if (day === null) {
        send(res, 400, { error: "a finished UTC day, YYYY-MM-DD" }, cors);
        return;
      }
      try {
        send(res, 200, await settleDay(referralDeps, auth.uid, day), cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    const userReferrals = /^\/v1\/admin\/users\/([^/]+)\/referrals$/.exec(path);
    if (userReferrals !== null && req.method === "GET") {
      try {
        send(res, 200, await readUserReferrals(referralDeps, decodeURIComponent(userReferrals[1] ?? "")), cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    const reportAward = /^\/v1\/admin\/reports\/([^/]+)\/award$/.exec(path);
    if (reportAward !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const micros = parseAward(raw);
      if (micros === null) {
        send(res, 400, { error: "an award is whole micros, above 0 and at most $100" }, cors);
        return;
      }
      const outcome = await awardReport({ store, clock }, auth.uid, decodeURIComponent(reportAward[1] ?? ""), micros);
      if (outcome.ok) send(res, 200, outcome, cors);
      else send(res, outcome.error === "not-found" ? 404 : 409, { error: outcome.error }, cors);
      return;
    }

    if (path === "/v1/admin/growth" && req.method === "GET") {
      const now = clock.now();
      await store.writeAudit({ adminUid: auth.uid, action: "read-growth", subjectUid: "*", at: now });
      const [stats, previous] = await Promise.all([
        store.growthStats(now), store.growthDayBaseline?.(now - 86400000).catch(() => null) ?? Promise.resolve(null),
      ]);
      // Postgres counts these in the background (20261204130000): "As of" is when it did, and
      // the stored baseline is a day before that.
      const countedAt = stats.countedAt ?? now;
      // Partner cards count as ads shown too, over the same windows as the figures they join
      // (2026-12-06: their 1, 7 and 30 days ended at "now" while the rest ended up to ten minutes
      // earlier). Yesterday's total is today's less the day before the count.
      const network = await (store.networkImpressions?.summary(countedAt).catch(() => null) ?? Promise.resolve(null));
      send(res, 200, { ...growthToWire(withNetworkImpressions(stats, network)), asOf: countedAt, dayComparison: { asOf: countedAt - 86400000,
        previous: previous === null ? null : { ...previous, adsShown: previous.adsShown + (network === null ? 0 : Math.max(0, network.total - network.last1d)), creditedMicros: previous.creditedMicros.toString(), paidOutMicros: previous.paidOutMicros?.toString() ?? null },
      } }, { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/model-health" && req.method === "GET") {
      const days = Math.min(90, daysFrom(url, 7));
      send(res, 200, { days, models: await readModelHealth({ store, clock }, days) }, { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/models" && req.method === "GET") {
      send(res, 200, await readModelCatalog(store), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/models" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const overrides = parseModelCatalog(raw);
      if (overrides === null) {
        send(res, 400, { error: "malformed catalog" }, cors);
        return;
      }
      send(res, 200, await saveModelCatalog({ store, clock }, auth.uid, overrides), cors);
      return;
    }

    if (path === "/v1/admin/overview" && req.method === "GET") {
      send(res, 200, await handleOverview({ store, clock }, auth.uid), cors);
      return;
    }

    if (path === "/v1/admin/reports" && req.method === "GET") {
      const page = await handleAdminListReports({ store, clock, ids }, auth.uid, pageFrom(url));
      // When each report was last answered, so the queue shows who already heard back. Mail being
      // unavailable must not take the list down with it.
      const repliedAt = options.mailing === undefined ? {} : await options.mailing.repliedAt(page.rows.map((row) => row.reportId)).catch(() => ({}));
      send(res, 200, { ...page, repliedAt }, cors);
      return;
    }

    const reportReply = /^\/v1\/admin\/reports\/([^/]+)\/reply$/.exec(path);
    if (reportReply !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const outcome = await handleReportReply(
        { store, clock, ...(options.mailing === undefined ? {} : { mailing: options.mailing }), ...(options.reportReplyMailer === undefined ? {} : { mailer: options.reportReplyMailer }) },
        auth.uid, decodeURIComponent(reportReply[1] ?? ""), raw,
      );
      send(res, outcome.status, outcome.body, cors);
      return;
    }

    if (path === "/v1/admin/email/announce" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const outcome = await handleAnnounce({ store, clock, siteOrigin, ...(options.mailing === undefined ? {} : { mailing: options.mailing }), ...(options.statusAlerts === undefined ? {} : { statusAlerts: options.statusAlerts }) }, auth.uid, raw);
      send(res, outcome.status, outcome.body, cors);
      return;
    }

    const reportStatus = /^\/v1\/admin\/reports\/([^/]+)\/status$/.exec(path);
    if (reportStatus !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = (raw as Record<string, unknown>)["status"];
      if (typeof next !== "string" || !REPORT_STATUSES.has(next)) {
        send(res, 400, { error: "malformed status" }, cors);
        return;
      }
      const changed = await handleSetReportStatus(
        payoutDeps,
        auth.uid,
        decodeURIComponent(reportStatus[1] ?? ""),
        next as "open" | "triaged" | "closed",
      );
      send(res, changed ? 200 : 404, changed ? { ok: true, status: next } : { error: "not-found" }, cors);
      return;
    }

    const reportDelete = /^\/v1\/admin\/reports\/([^/]+)\/delete$/.exec(path);
    if (reportDelete !== null && req.method === "POST") {
      const removed = await handleDeleteReport(
        payoutDeps,
        auth.uid,
        decodeURIComponent(reportDelete[1] ?? ""),
      );
      send(res, removed ? 200 : 404, removed ? { ok: true } : { error: "not-found" }, cors);
      return;
    }

    if (path === "/v1/admin/withdrawals" && req.method === "GET") {
      const asked = url.searchParams.get("status");
      // An unknown status reads as "no filter" rather than as an error: the alternative is
      // an admin screen that shows a 400 because a query string was mistyped.
      const status = asked !== null && WITHDRAWAL_STATUSES.has(asked) ? asked : null;
      send(
        res,
        200,
        await listWithdrawals(
          payoutDeps,
          auth.uid,
          status as import("./store.ts").WithdrawalStatus | null,
          pageFrom(url),
        ),
        cors,
      );
      return;
    }

    if (path === "/v1/admin/payout-corridors" && req.method === "GET") {
      await store.writeAudit({
        adminUid: auth.uid,
        action: "read-payout-corridors",
        subjectUid: "*",
        at: clock.now(),
      });
      send(res, 200, { corridors: await store.listPayoutCorridors(false) }, cors);
      return;
    }

    const payoutCorridor = /^\/v1\/admin\/payout-corridors\/([A-Z]{2})\/([A-Z]{3})$/.exec(path);
    if (payoutCorridor !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = raw as Record<string, unknown>;
      const enabled = body["enabled"];
      const requiredFields = body["requiredFields"];
      const sourceNote = body["sourceNote"];
      const supported = new Set<string>(PAYOUT_FIELD_KINDS);
      if (
        typeof enabled !== "boolean" ||
        !Array.isArray(requiredFields) ||
        requiredFields.length === 0 ||
        requiredFields.some((field) => typeof field !== "string" || !supported.has(field)) ||
        typeof sourceNote !== "string" ||
        sourceNote.trim().length < 10 ||
        sourceNote.trim().length > 500
      ) {
        send(res, 400, { error: "malformed payout corridor" }, cors);
        return;
      }
      const now = clock.now();
      const country = payoutCorridor[1] ?? "";
      const currency = payoutCorridor[2] ?? "";
      const record = {
        country,
        currency,
        enabled,
        requiredFields: requiredFields as import("./store.ts").PayoutFieldKind[],
        sourceNote: sourceNote.trim(),
        verifiedAt: enabled ? now : null,
        updatedAt: now,
        updatedBy: auth.uid,
      };
      await store.putPayoutCorridor(record);
      await store.writeAudit({
        adminUid: auth.uid,
        action: `payout-corridor:${country}:${currency}:${enabled ? "enabled" : "disabled"}`,
        subjectUid: "*",
        at: now,
      });
      send(res, 200, record, cors);
      return;
    }

    const withdrawalApprove = /^\/v1\/admin\/withdrawals\/([^/]+)\/approve$/.exec(path);
    if (withdrawalApprove !== null && req.method === "POST") {
      settlePayout(
        await approveWithdrawal(
          payoutDeps,
          auth.uid,
          decodeURIComponent(withdrawalApprove[1] ?? ""),
        ),
      );
      return;
    }

    const withdrawalPaid = /^\/v1\/admin\/withdrawals\/([^/]+)\/paid$/.exec(path);
    if (withdrawalPaid !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const providerRef = parseProviderRef(raw);
      if (providerRef === null) {
        // Refused rather than defaulted: the reference is the only link from this record
        // to the transfer that actually moved the money.
        send(res, 400, { error: "malformed providerRef" }, cors);
        return;
      }
      settlePayout(
        await markWithdrawalPaid(
          payoutDeps,
          auth.uid,
          decodeURIComponent(withdrawalPaid[1] ?? ""),
          providerRef,
        ),
      );
      return;
    }

    /*
     * The bank details for one request, read at the moment somebody makes the transfer.
     *
     * Deliberately not part of the queue. The list hands out masked summaries, so opening
     * the admin screen no longer decrypts every account on the page - and this route's
     * audit line names the withdrawal, which the list's never could.
     */
    const withdrawalDestination = /^\/v1\/admin\/withdrawals\/([^/]+)\/destination$/.exec(path);
    if (withdrawalDestination !== null && req.method === "GET") {
      settlePayout(
        await readWithdrawalDestination(
          payoutDeps,
          auth.uid,
          decodeURIComponent(withdrawalDestination[1] ?? ""),
        ),
      );
      return;
    }

    /* The transfer bounced after it had been recorded as sent. */
    const withdrawalReturned = /^\/v1\/admin\/withdrawals\/([^/]+)\/returned$/.exec(path);
    if (withdrawalReturned !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const note = parseDecisionNote(raw);
      if (note === null) {
        send(res, 400, { error: "malformed note" }, cors);
        return;
      }
      settlePayout(
        await returnWithdrawal(
          payoutDeps,
          auth.uid,
          decodeURIComponent(withdrawalReturned[1] ?? ""),
          note,
        ),
      );
      return;
    }

    const withdrawalReject = /^\/v1\/admin\/withdrawals\/([^/]+)\/reject$/.exec(path);
    if (withdrawalReject !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const note = parseDecisionNote(raw);
      if (note === null) {
        send(res, 400, { error: "malformed note" }, cors);
        return;
      }
      settlePayout(
        await rejectWithdrawal(
          payoutDeps,
          auth.uid,
          decodeURIComponent(withdrawalReject[1] ?? ""),
          note,
        ),
      );
      return;
    }

    if (path === "/v1/admin/users" && req.method === "GET") {
      send(res, 200, await handleListUsers({ store, clock }, auth.uid, pageFrom(url)), cors);
      return;
    }

    // Ad integrity alerts and the network circuit breakers (adIntegrity.ts); a breaker only closes by hand, here.
    if (path === "/v1/admin/ad-integrity" && req.method === "GET") {
      await store.writeAudit({ adminUid: auth.uid, action: "read-ad-integrity", subjectUid: "*", at: clock.now() });
      const [alerts, breakers] = await Promise.all([adIntegrity.listAlerts(100), adIntegrity.breakers()]);
      send(res, 200, { alerts, breakers }, { ...cors, "cache-control": "no-store" });
      return;
    }
    // Ad safety (adSafety.ts): the switches, every network's breaker, recent alerts, and held earnings in one read.
    if (path === "/v1/admin/ad-safety" && req.method === "GET") {
      const [settings, alerts, breakers, networks, holds, traffic] = await Promise.all([
        readAdSafety(store.adSafety),
        adIntegrity.listAlerts(50).catch(() => []),
        adIntegrity.breakers().catch(() => []),
        store.adNetworks?.list().catch(() => []) ?? [],
        store.earningHolds?.list(100).catch(() => null) ?? null,
        // What the card traffic rules saw (adTraffic.ts); null before migration 20261206120000.
        store.trafficSignals?.summary(clock.now()).catch(() => null) ?? null,
      ]);
      // What each desktop place showed (adPlaces.ts); null before migration 20261206180000.
      const places = await (store.adPlaceViews?.summary(clock.now()).catch(() => null) ?? null);
      send(res, 200, {
        settings, alerts, breakers, holds, traffic, places,
        networks: networks.map((network) => ({ id: network.id, name: network.name, provider: network.provider, enabled: network.enabled })),
      }, { ...cors, "cache-control": "no-store" });
      return;
    }
    // Lifecycle email (lifecycleEmails.ts): every kind with its switch and 30-day counts, the
    // one-time call-back to advertisers from before, and a sample of any kind to the admin.
    if (path.startsWith("/v1/admin/lifecycle-emails")) {
      const lifecycle = options.lifecycleEmails;
      if (lifecycle === undefined) { send(res, 503, { error: "Lifecycle email isn't configured on this server." }, cors); return; }
      const missing = "Run migration 20261202150000_lifecycle_emails.sql, then try again.";
      const read = async () => {
        const [stats, backfill] = await Promise.all([lifecycle.admin.list(clock.now()), lifecycle.admin.backfill(clock.now(), false)]);
        const byKind = new Map(stats.map((row) => [row.kind, row]));
        return {
          kinds: (Object.keys(LIFECYCLE_KINDS) as LifecycleKind[]).map((kind) => ({
            kind, ...LIFECYCLE_KINDS[kind],
            enabled: byKind.get(kind)?.enabled ?? LIFECYCLE_KINDS[kind].enabledByDefault,
            pending: byKind.get(kind)?.pending ?? 0, sent30d: byKind.get(kind)?.sent30d ?? 0,
            delivered30d: byKind.get(kind)?.delivered30d ?? 0, failed30d: byKind.get(kind)?.failed30d ?? 0,
            lastSentAt: byKind.get(kind)?.lastSentAt ?? null,
          })),
          backfill,
        };
      };
      if (path === "/v1/admin/lifecycle-emails" && req.method === "GET") {
        try { send(res, 200, await read(), { ...cors, "cache-control": "no-store" }); } catch { send(res, 503, { error: missing }, cors); }
        return;
      }
      if (path === "/v1/admin/lifecycle-emails" && (req.method === "POST" || req.method === "PUT")) {
        const raw = await jsonBodyOr400();
        if (raw === undefined) return;
        const body = raw as Record<string, unknown>;
        if (!isLifecycleKind(body["kind"]) || typeof body["enabled"] !== "boolean") { send(res, 400, { error: "Send a known kind and enabled: true or false." }, cors); return; }
        try { await lifecycle.admin.setEnabled(body["kind"], body["enabled"], auth.uid, clock.now()); } catch { send(res, 503, { error: missing }, cors); return; }
        await store.writeAudit({ adminUid: auth.uid, action: `lifecycle-email-${body["enabled"] ? "on" : "off"}:${body["kind"]}`, subjectUid: "*", at: clock.now() });
        send(res, 200, await read(), { ...cors, "cache-control": "no-store" });
        return;
      }
      if (path === "/v1/admin/lifecycle-emails/backfill" && req.method === "POST") {
        let queued: number;
        try { queued = await lifecycle.admin.backfill(clock.now(), true); } catch { send(res, 503, { error: missing }, cors); return; }
        await store.writeAudit({ adminUid: auth.uid, action: `lifecycle-email-backfill:${queued}`, subjectUid: "*", at: clock.now() });
        send(res, 200, { queued, ...(await read()) }, { ...cors, "cache-control": "no-store" });
        return;
      }
      if (path === "/v1/admin/lifecycle-emails/test" && req.method === "POST") {
        const raw = await jsonBodyOr400();
        if (raw === undefined) return;
        const kind = (raw as Record<string, unknown>)["kind"];
        if (!isLifecycleKind(kind)) { send(res, 400, { error: "Send a known kind." }, cors); return; }
        if (lifecycle.sendTest === undefined) { send(res, 503, { error: "Email sending isn't configured on this server." }, cors); return; }
        const me = await store.getUser(auth.uid);
        if (me?.email === undefined || me.emailVerified !== true) { send(res, 409, { error: "Your account needs a verified email to receive a test." }, cors); return; }
        const sent = await lifecycle.sendTest(kind, me.email, me.displayName ?? null);
        if ("providerId" in sent) send(res, 200, { sent: true, to: me.email }, { ...cors, "cache-control": "no-store" });
        else send(res, 502, { error: `The test didn't send (${sent.code}).` }, cors);
        return;
      }
      send(res, 404, { error: "not-found" }, cors);
      return;
    }
    // The home page's lead button (siteHome.ts).
    if (path === "/v1/admin/site-home" && req.method === "GET") {
      send(res, 200, { home: await readSiteHome(store.siteHome) }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/admin/site-home" && (req.method === "PUT" || req.method === "POST")) {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = parseSiteHome(raw);
      if (next === null) { send(res, 400, { error: "heroLead must be browser or desktop" }, cors); return; }
      if (store.siteHome === undefined) { send(res, 503, { error: "the home page setting is not available on this server" }, cors); return; }
      try { await store.siteHome.put(next, auth.uid, clock.now()); } catch { send(res, 503, { error: "Run migration 20261206170000_conversion_insights.sql, then save again." }, cors); return; }
      send(res, 200, { home: await readSiteHome(store.siteHome) }, { ...cors, "cache-control": "no-store" });
      return;
    }
    // The first-deposit match switch (advertiserOffer.ts).
    if (path === "/v1/admin/advertiser-offer" && req.method === "GET") {
      send(res, 200, { offer: adminOffer(await readAdvertiserOffer(store.advertiserOffer), clock.now()) }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/admin/advertiser-offer" && (req.method === "PUT" || req.method === "POST")) {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = parseAdvertiserOffer(raw, clock.now());
      if (next === null) { send(res, 400, { error: "malformed offer: whole dollars, a bonus no larger than the minimum, and an end within a year" }, cors); return; }
      if (store.advertiserOffer === undefined) { send(res, 503, { error: "the advertiser offer is not available on this server" }, cors); return; }
      try { await store.advertiserOffer.put(next, auth.uid, clock.now()); } catch { send(res, 503, { error: "Run migration 20261202120000_first_deposit_match.sql, then save again." }, cors); return; }
      send(res, 200, { offer: adminOffer(await readAdvertiserOffer(store.advertiserOffer), clock.now()) }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/admin/ad-safety" && (req.method === "PUT" || req.method === "POST")) {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = parseAdSafety(raw);
      if (next === null) { send(res, 400, { error: "malformed ad safety settings" }, cors); return; }
      if (store.adSafety === undefined) { send(res, 503, { error: "ad safety settings are not available on this server" }, cors); return; }
      try { await store.adSafety.put(next, auth.uid, clock.now()); } catch {
        const needed = ["20261126120000_ad_safety_settings.sql", ...(next.traffic === undefined ? [] : ["20261206120000_ad_traffic.sql"]), ...(next.placesOff === undefined ? [] : ["20261206180000_ad_places.sql"])];
        send(res, 503, { error: `Run migration${needed.length > 1 ? "s" : ""} ${needed.join(" and ")}, then save again.` }, cors);
        return;
      }
      send(res, 200, { settings: await readAdSafety(store.adSafety) }, { ...cors, "cache-control": "no-store" });
      return;
    }
    // A breaker opened by hand: the network stops serving and paying at once, until Resume.
    const adBreakerPause = /^\/v1\/admin\/ad-integrity\/([a-z0-9_-]{1,40})\/pause$/.exec(path);
    if (adBreakerPause !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const note = typeof (raw as Record<string, unknown>)["note"] === "string" ? String((raw as Record<string, unknown>)["note"]).slice(0, 300) : "";
      const opened = await adIntegrity.openBreaker({ network: adBreakerPause[1] ?? "", reason: MANUAL_PAUSE_REASON, details: { by: auth.uid, ...(note === "" ? {} : { note }) }, now: clock.now() });
      await store.writeAudit({ adminUid: auth.uid, action: `ad-breaker-pause:${adBreakerPause[1] ?? ""}`, subjectUid: adBreakerPause[1] ?? "", at: clock.now() });
      send(res, 200, { opened }, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/admin/earning-holds" && req.method === "GET") {
      if (store.earningHolds === undefined) { send(res, 200, { holds: [], accounts: 0, heldMicros: "0" }, { ...cors, "cache-control": "no-store" }); return; }
      send(res, 200, await store.earningHolds.list(200), { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/admin/earning-holds/release" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const release = parseHoldRelease(raw);
      if (release === null) { send(res, 400, { error: "choose one account (uid) or all: true" }, cors); return; }
      if (store.earningHolds === undefined) { send(res, 404, { error: "no holds on this server" }, cors); return; }
      const released = await store.earningHolds.release({ ...release, adminUid: auth.uid, now: clock.now() });
      send(res, 200, { released }, { ...cors, "cache-control": "no-store" });
      return;
    }
    const adBreakerReset = /^\/v1\/admin\/ad-integrity\/([a-z0-9_-]{1,40})\/reset$/.exec(path);
    if (adBreakerReset !== null && req.method === "POST") {
      const closed = await adIntegrity.closeBreaker({ network: adBreakerReset[1] ?? "", adminUid: auth.uid, now: clock.now() });
      send(res, closed ? 200 : 404, { closed }, { ...cors, "cache-control": "no-store" });
      return;
    }

    // Accounts held for ad-farming review, and the decision on each (earningReviewRoutes.ts).
    if (path === "/v1/admin/earning-reviews" && req.method === "GET") {
      const result = await handleListEarningReviews({ store, clock }, auth.uid, url.searchParams.get("status"));
      send(res, result.status, result.body, { ...cors, "cache-control": "no-store" });
      return;
    }
    const earningReviewDecision = /^\/v1\/admin\/earning-reviews\/([^/]+)$/.exec(path);
    if (earningReviewDecision !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const result = await handleDecideEarningReview({ store, clock }, auth.uid, decodeURIComponent(earningReviewDecision[1] ?? ""), raw);
      send(res, result.status, result.body, { ...cors, "cache-control": "no-store" });
      return;
    }

    /*
     * Abuse guard (abuse.ts): flags, temporary bans and email-domain blocks. Admin-only by the
     * gate above. Every change goes through one database function that writes its own audit
     * row (who, whom, why, until), and to the admin audit log as well.
     */
    if (path.startsWith("/v1/admin/abuse")) {
      const abuse = store.abuse;
      const noStore = { ...cors, "cache-control": "no-store" };
      const missing = { error: "unavailable", message: "The abuse guard needs migration 20261207120000_account_abuse.sql. Run it, then reload." };
      if (abuse === undefined) { send(res, 503, missing, noStore); return; }
      const now = clock.now();
      const until = (hours: number | null): number | null => (hours === null ? null : now + hours * 3_600_000);
      try {
        if (path === "/v1/admin/abuse" && req.method === "GET") {
          send(res, 200, await abuse.overview(now), noStore);
          return;
        }
        if (path === "/v1/admin/abuse/scan" && req.method === "POST") {
          await store.writeAudit({ adminUid: auth.uid, action: "abuse-scan", subjectUid: "*", at: now });
          send(res, 200, { scan: await abuse.scan(now) }, noStore);
          return;
        }
        if (path === "/v1/admin/abuse/settings" && req.method === "POST") {
          const raw = await jsonBodyOr400();
          if (raw === undefined) return;
          const next = parseAbuseSettings(raw);
          if (next === null) { send(res, 400, { error: "malformed settings" }, noStore); return; }
          await abuse.putSettings(next, auth.uid, now);
          await store.writeAudit({ adminUid: auth.uid, action: `abuse-settings:auto-ban-${next.autoBan ? "on" : "off"}`, subjectUid: "*", at: now });
          send(res, 200, { settings: await abuse.settings() }, noStore);
          return;
        }
        if (path === "/v1/admin/abuse/ban" && req.method === "POST") {
          const raw = await jsonBodyOr400();
          if (raw === undefined) return;
          const ask = parseBanRequest(raw);
          if (ask === null) { send(res, 400, { error: "malformed ban", message: "Give one or more account ids, hours (or null for until lifted) and a reason." }, noStore); return; }
          // Refused out loud rather than skipped: banning yourself locks out the person who would lift it.
          if (ask.uids.includes(auth.uid)) { send(res, 409, { error: "cannot-ban-self", message: "An administrator cannot ban their own account." }, noStore); return; }
          const banned = await abuse.ban({ uids: ask.uids, until: until(ask.hours), reason: ask.reason, source: "admin", domain: null, actor: auth.uid, now });
          for (const uid of ask.uids.slice(0, 50)) await store.writeAudit({ adminUid: auth.uid, action: `abuse-ban:${ask.hours === null ? "lasting" : `${ask.hours}h`}`, subjectUid: uid, at: now });
          send(res, 200, { banned, skipped: ask.uids.length - banned }, noStore);
          return;
        }
        if (path === "/v1/admin/abuse/unban" && req.method === "POST") {
          const raw = await jsonBodyOr400();
          if (raw === undefined) return;
          const uid = (raw as Record<string, unknown>)["uid"];
          if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) { send(res, 400, { error: "malformed uid" }, noStore); return; }
          const lifted = await abuse.unban(uid, auth.uid, now);
          await store.writeAudit({ adminUid: auth.uid, action: "abuse-unban", subjectUid: uid, at: now });
          send(res, 200, { lifted }, noStore);
          return;
        }
        if (path === "/v1/admin/abuse/dismiss" && req.method === "POST") {
          const raw = await jsonBodyOr400();
          if (raw === undefined) return;
          const uid = (raw as Record<string, unknown>)["uid"];
          if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) { send(res, 400, { error: "malformed uid" }, noStore); return; }
          send(res, 200, { dismissed: await abuse.dismiss(uid, auth.uid, now) }, noStore);
          return;
        }
        if (path === "/v1/admin/abuse/domains" && req.method === "POST") {
          const raw = await jsonBodyOr400();
          if (raw === undefined) return;
          const ask = parseDomainBlock(raw);
          if (ask === null) { send(res, 400, { error: "malformed block", message: "Give a domain like example.com, hours (or null for until lifted) and a reason." }, noStore); return; }
          const refused = domainRefusal(ask.domain);
          if (refused !== null) { send(res, 409, { error: refused.why, message: refused.message }, noStore); return; }
          const banned = await abuse.blockDomain({ domain: ask.domain, until: until(ask.hours), reason: ask.reason, actor: auth.uid, now, banAccounts: ask.banAccounts });
          await store.writeAudit({ adminUid: auth.uid, action: `abuse-block-domain:${ask.domain}`, subjectUid: "*", at: now });
          send(res, 200, { domain: ask.domain, banned }, noStore);
          return;
        }
        if (path === "/v1/admin/abuse/domains/unblock" && req.method === "POST") {
          const raw = await jsonBodyOr400();
          if (raw === undefined) return;
          const domain = normalizeDomain((raw as Record<string, unknown>)["domain"]);
          if (domain === null) { send(res, 400, { error: "malformed domain" }, noStore); return; }
          const lifted = await abuse.unblockDomain({ domain, actor: auth.uid, now, liftBans: (raw as Record<string, unknown>)["liftBans"] === true });
          await store.writeAudit({ adminUid: auth.uid, action: `abuse-unblock-domain:${domain}`, subjectUid: "*", at: now });
          send(res, 200, { domain, lifted }, noStore);
          return;
        }
      } catch (error) {
        if (error instanceof DomainRefused) { send(res, 409, { error: error.why, message: error.message }, noStore); return; }
        // Before the migration every call fails; say what to run rather than a bare 500.
        send(res, 503, missing, noStore);
        return;
      }
      send(res, 404, { error: "not-found" }, noStore);
      return;
    }

    const userStatus = /^\/v1\/admin\/users\/([^/]+)\/status$/.exec(path);
    if (userStatus !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = (raw as Record<string, unknown>)["status"];
      if (next !== "active" && next !== "banned") {
        send(res, 400, { error: "malformed status" }, cors);
        return;
      }
      try {
        await handleSetUserStatus(
          { store, clock },
          auth.uid,
          decodeURIComponent(userStatus[1] ?? ""),
          next,
        );
      } catch (error) {
        if (error instanceof CannotBanSelfError) send(res, 409, { error: "cannot-ban-self", message: error.message }, cors);
        else send(res, 404, { error: "not-found" }, cors);
        return;
      }
      // "Active" means active: it also lifts a suspension from Admin > Abuse (abuse.ts), or the
      // switch would say active while every request is still refused.
      if (next === "active") await store.abuse?.unban(decodeURIComponent(userStatus[1] ?? ""), auth.uid, clock.now()).catch(() => false);
      // The account's state as it now stands, so the panel shows what the server holds rather
      // than what it asked for. A ban applies to the account's next request (accountBan.ts).
      send(res, 200, { ok: true, status: next }, cors);
      return;
    }

    // What advertisers did and decided (advertiserBehaviour.ts): the funnel, checkouts, the
    // rates and budgets they chose, and what they changed afterwards, over 7 to 365 days.
    if (path === "/v1/admin/advertiser-behaviour" && req.method === "GET") {
      const now = clock.now();
      const asked = Number(url.searchParams.get("days") ?? 90);
      const days = Number.isInteger(asked) && asked >= 7 && asked <= 365 ? asked : 90;
      if (store.advertiserBehaviour === undefined) {
        send(res, 503, { error: "unavailable" }, { ...cors, "cache-control": "no-store" });
        return;
      }
      await store.writeAudit({ adminUid: auth.uid, action: "read-advertiser-behaviour", subjectUid: "*", at: now });
      const rows = await store.advertiserBehaviour.rows(now - days * 86_400_000).catch(() => null);
      if (rows === null) {
        send(res, 503, { error: "not-ready", message: "Run migration 20261206150000_advertiser_events.sql to count advertiser behaviour." }, { ...cors, "cache-control": "no-store" });
        return;
      }
      send(res, 200, summarizeAdvertiserBehaviour(rows, now, days), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/advertisers" && req.method === "GET") {
      const advertisers = await handleListAdvertisers({ store, clock }, auth.uid);
      // Money is bigint in the store and a decimal string on the wire, as everywhere.
      send(
        res,
        200,
        {
          advertisers: advertisers.map((a) => ({
            ...a,
            fundedMicros: a.fundedMicros.toString(),
            reservedMicros: a.reservedMicros.toString(),
          })),
        },
        cors,
      );
      return;
    }

    if (path === "/v1/admin/active-ads" && req.method === "GET") {
      send(res, 200, await handleAdminActiveAds({ store, clock }, auth.uid), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/ad-health" && req.method === "GET") {
      if (store.adHealth === undefined) {
        send(res, 503, { error: "unavailable", message: "Ad health store is not wired on this deployment." }, { ...cors, "cache-control": "no-store" });
        return;
      }
      const now = clock.now();
      const windowHours = normalizeHealthHours(url.searchParams.get("hours"));
      const since = now - windowHours * 3_600_000;
      const bucketMs = bucketMsForHours(windowHours);
      await store.writeAudit({ adminUid: auth.uid, action: "read-ad-health", subjectUid: "*", at: now });
      const started = Date.now();
      const snap = await store.adHealth.snapshot(since, now, bucketMs).catch(() => null);
      const dbLatencyMs = Math.max(0, Date.now() - started);
      if (snap === null) {
        send(res, 503, { error: "not-ready", message: "Run migration 20261210150000_admin_ad_health.sql to enable real-time ad health." }, { ...cors, "cache-control": "no-store" });
        return;
      }
      const report = summarizeAdHealth(snap, {
        now,
        windowHours,
        since,
        bucketMs,
        dbLatencyMs,
        advertiserApiReady: store.advertiserApi !== undefined,
        clickSigningConfigured: clickKey() !== null,
      });
      send(res, 200, report, { ...cors, "cache-control": "no-store" });
      return;
    }

    const advertiserCampaigns = /^\/v1\/admin\/advertisers\/([^/]+)\/campaigns$/.exec(path);
    if (advertiserCampaigns !== null && req.method === "GET") {
      const campaigns = await handleAdminCampaigns({ store, clock }, auth.uid, decodeURIComponent(advertiserCampaigns[1]!));
      send(res, campaigns === null ? 404 : 200, campaigns === null ? { error: "not-found" } : { campaigns }, cors);
      return;
    }

    const advertiserStatus = /^\/v1\/admin\/advertisers\/([^/]+)\/status$/.exec(path);
    if (advertiserStatus !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = (raw as Record<string, unknown>)["status"];
      if (next !== "active" && next !== "suspended") {
        send(res, 400, { error: "malformed status" }, cors);
        return;
      }
      const updated = await handleSetAdvertiserStatus(
        { store, clock },
        auth.uid,
        decodeURIComponent(advertiserStatus[1] ?? ""),
        next,
      );
      if (updated === null) {
        send(res, 404, { error: "not-found" }, cors);
        return;
      }
      send(res, 200, { ok: true, status: updated.status }, cors);
      return;
    }

    if (path === "/v1/admin/notices" && req.method === "GET") {
      send(res, 200, { notices: await handleListNotices({ store, clock }, auth.uid) }, cors);
      return;
    }

    if (path === "/v1/admin/notices" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parseNotice(raw);
      if (input === null) {
        send(res, 400, { error: "malformed notice" }, cors);
        return;
      }
      send(res, 200, await handlePublishNotice({ store, clock, ids }, auth.uid, input), cors);
      return;
    }

    const retractNotice = /^\/v1\/admin\/notices\/([^/]+)\/retract$/.exec(path);
    if (retractNotice !== null && req.method === "POST") {
      const updated = await handleRetractNotice(
        { store, clock },
        auth.uid,
        decodeURIComponent(retractNotice[1] ?? ""),
      );
      if (updated === null) {
        send(res, 404, { error: "not-found" }, cors);
        return;
      }
      send(res, 200, updated, cors);
      return;
    }

    /*
     * The status page's incident log, written from the admin panel.
     *
     * `GET` returns every incident, resolved ones included - the panel is the record, and
     * an incident that vanished on resolution would be a record of nothing. `POST` opens
     * one with its first update; later updates append to an existing incident. The public
     * page reads the same rows through `/v1/status`.
     */
    if (path === "/v1/admin/status/subscribers" && req.method === "GET") {
      if (!options.statusAlerts) { send(res, 503, { error: "unavailable" }, cors); return; }
      send(res, 200, await options.statusAlerts.counts(), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/status" && req.method === "GET") {
      send(res, 200, await handleListStatus({ store, clock }, auth.uid), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/admin/status/incidents" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parseIncidentDraft(raw);
      if (input === null) {
        send(res, 400, { error: "malformed incident" }, cors);
        return;
      }
      send(res, 200, await handleCreateStatusIncident({ store, clock, ids }, auth.uid, input), cors);
      return;
    }

    const statusUpdate = /^\/v1\/admin\/status\/incidents\/([^/]+)\/updates$/.exec(path);
    if (statusUpdate !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parseIncidentUpdate(raw);
      if (input === null) {
        send(res, 400, { error: "malformed status update" }, cors);
        return;
      }
      const updated = await handleAddStatusIncidentUpdate(
        { store, clock, ids },
        auth.uid,
        decodeURIComponent(statusUpdate[1] ?? ""),
        input,
      );
      if (updated === null) {
        send(res, 404, { error: "not-found" }, cors);
        return;
      }
      send(res, 200, updated, cors);
      return;
    }

    if (path === "/v1/admin/admins" && req.method === "GET") {
      send(res, 200, { admins: await handleListAdmins({ store, clock }, auth.uid) }, cors);
      return;
    }

    if (path === "/v1/admin/admins" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const email = parseAdminEmail(raw);
      if (email === null) {
        send(res, 400, { error: "malformed email" }, cors);
        return;
      }
      const result = await handleAddAdmin({ store, clock }, auth.uid, email);
      if (!result.ok) {
        send(res, 409, { error: result.reason }, cors);
        return;
      }
      send(res, 200, { admins: result.admins }, cors);
      return;
    }

    if (path === "/v1/admin/admins/remove" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const email = parseAdminEmail(raw);
      if (email === null) {
        send(res, 400, { error: "malformed email" }, cors);
        return;
      }
      const result = await handleRemoveAdmin({ store, clock }, auth.uid, email);
      if (!result.ok) {
        // 409 for both: the request was well formed and the server refused it. A 404 for
        // "not an admin" would leak whether an address is one to anybody who can reach
        // this route - which is only ever another admin, but the distinction costs nothing.
        send(res, 409, { error: result.reason }, cors);
        return;
      }
      send(res, 200, { admins: result.admins }, cors);
      return;
    }

    if (path === "/v1/admin/creatives" && req.method === "GET") {
      // Defaults to the review queue; ?status= lets the test-ad screen reach approved
      // ones too. An unknown value falls back to pending rather than erroring.
      const wanted = url.searchParams.get("status");
      const creatives =
        wanted === "approved" || wanted === "rejected"
          ? await store.creativesByStatus(wanted)
          : await handleReviewQueue({ store, clock }, auth.uid);

      send(res, 200, { creatives }, cors);
      return;
    }

    const creativeStatus = /^\/v1\/admin\/creatives\/([^/]+)\/status$/.exec(path);
    if (creativeStatus !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const next = (raw as Record<string, unknown>)["status"];
      if (next !== "approved" && next !== "rejected" && next !== "pending") {
        send(res, 400, { error: "malformed status" }, cors);
        return;
      }
      const updated = await handleSetCreativeStatus(
        { store, clock },
        auth.uid,
        decodeURIComponent(creativeStatus[1] ?? ""),
        next,
      );
      if (updated === null) {
        send(res, 404, { error: "not-found" }, cors);
        return;
      }
      send(res, 200, updated, cors);
      return;
    }

    /*
     * POST /v1/admin/rehost-assets - repair creatives whose artwork is still inline.
     *
     * One-shot and idempotent. Needed once, for rows written before creatives learned to
     * store their artwork separately; those rows cannot be served at all, so this is the
     * difference between an ad system that works and one that silently has no inventory.
     */
    if (path === "/v1/admin/rehost-assets" && req.method === "POST") {
      const result = await handleRehostAssets({ store, clock }, auth.uid, requestOrigin(req));
      send(res, 200, result, cors);
      return;
    }

    if (path === "/v1/admin/test-serve" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const fields = raw as Record<string, unknown>;
      const targetUid = typeof fields["uid"] === "string" ? fields["uid"] : "";
      const creativeId = typeof fields["creativeId"] === "string" ? fields["creativeId"] : "";

      if (targetUid.length === 0 || creativeId.length === 0) {
        send(res, 400, { error: "malformed test serve" }, cors);
        return;
      }

      const queued = await handleQueueTestServe({ store, clock }, auth.uid, targetUid, creativeId);
      if (!queued.ok) {
        send(res, 404, { error: queued.error }, cors);
        return;
      }
      send(res, 200, { ok: true }, cors);
      return;
    }

    if (path === "/v1/admin/releases" && req.method === "GET") {
      send(res, 200, { releases: await handleListReleases({ store, clock }, auth.uid) }, cors);
      return;
    }

    if (path === "/v1/admin/releases" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;

      const version = (raw as { version?: unknown } | null)?.version;
      const existingVersion = typeof version === "string" && version.length <= 32 && (await store.getRelease(version)) !== null;
      const input = parseRelease(raw, { existingVersion });
      if (input === null) {
        send(res, 400, { error: "malformed release" }, cors);
        return;
      }

      send(res, 200, await handleSaveRelease({ store, clock }, auth.uid, input), cors);
      return;
    }

    if (path === "/v1/admin/posts" && req.method === "GET") {
      send(res, 200, { posts: await handleListPosts({ store, clock }, auth.uid) }, cors);
      return;
    }

    if (path === "/v1/admin/posts" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parsePost(raw);
      if (input === null) {
        send(res, 400, { error: "malformed post" }, cors);
        return;
      }
      send(res, 200, await handleSavePost({ store, clock }, auth.uid, input), cors);
      return;
    }

    /*
     * POST /v1/admin/post-assets - one image for a blog or docs page.
     *
     * The editor uploads first and writes second: the bytes land on the asset host and
     * the markdown keeps only the short URL, so post rows stay small and reads stay
     * fast. Admin-gated like every other `/v1/admin/` route, audited like every write.
     */
    if (path === "/v1/admin/post-assets" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const input = parsePostAsset(raw);
      if (input === null) {
        send(res, 400, { error: "malformed asset" }, cors);
        return;
      }
      const saved = await handleSavePostAsset(
        { store, clock, ids },
        auth.uid,
        requestOrigin(req),
        input.dataUrl,
      );
      if (saved === null) {
        send(res, 400, { error: "malformed asset" }, cors);
        return;
      }
      send(res, 200, saved, cors);
      return;
    }

    /*
     * Move a balance by hand, with a reason.
     *
     * The `adjustment` ledger kind existed from the first migration and nothing wrote one,
     * so every correction that was not a withdrawal outcome meant editing the database
     * directly - which is precisely what an append-only ledger exists to make unnecessary.
     */
    const adjust = ADMIN_ADJUST.exec(path);
    if (adjust !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseAdjustment(raw);
      if (body === null) {
        send(res, 400, { error: "malformed adjustment" }, cors);
        return;
      }
      settlePayout(
        await adjustBalance(
          payoutDeps,
          auth.uid,
          decodeURIComponent(adjust[1] ?? ""),
          body.micros,
          body.reason,
        ),
      );
      return;
    }

    const admin = ADMIN_LEDGER.exec(path);
    if (admin !== null && req.method === "GET") {
      const subject = decodeURIComponent(admin[1] ?? "");
      send(res, 200, await handleAdminLedger({ store, clock }, auth.uid, subject, pageFrom(url)), cors);
      return;
    }

    if (path === "/v1/admin/ad-networks" || path.startsWith("/v1/admin/ad-networks/")) {
      const raw = req.method === "GET" ? undefined : await jsonBodyOr400();
      if (req.method !== "GET" && raw === undefined) return;
      const result = await handleAdNetworkAdmin({ store, clock, ids, ...options.adNetworks, adtentionConfigured: () => (options.adtention?.publisherId()?.trim() ?? "") !== "", gravityConfigured: () => (options.gravity?.apiKey()?.trim() ?? "") !== "" }, auth.uid, path, req.method ?? "GET", raw);
      send(res, result.status, result.body, cors);
      return;
    }

    if ((path === "/v1/serve" || path === "/v1/serve/direct") && req.method === "POST") {
      let raw: unknown;
      try {
        raw = JSON.parse(await readBody(req));
      } catch {
        send(res, 400, { error: "malformed body" }, cors);
        return;
      }
      const body = parseServeRequest(raw);
      if (body === null) {
        send(res, 400, { error: "malformed serve request" }, cors);
        return;
      }
      // `config` is passed through rather than re-read: it is the same row the rate
      // limiter just used, and re-reading it would cost another round trip on the
      // path with the tightest budget. Kill-switch timing is unchanged - this config
      // was read milliseconds ago in this same request.
      // The country is the edge's, never the client's: use `edgeCountry` so Cloudflare's
      // stamped `request.cf.country` is honored even if `cf-ipcountry` is not forwarded.
      const country = edgeCountry(req);
      const region = country === null ? null : regionTag(country);
      const tags = region === null ? body.tags : [...body.tags, region];
      send(res, 200, await handleServe({
        store, clock, ids, ...options.adNetworks,
        firstPartyOnly: path === "/v1/serve/direct",
        assetOrigin: requestOrigin(req), trackClick: trackClick(siteOrigin),
      }, auth.uid, { ...body, tags }, config), cors);
      return;
    }

    if (path === "/v1/receipts" && req.method === "POST") {
      let raw: unknown;
      try {
        raw = JSON.parse(await readBody(req));
      } catch {
        send(res, 400, { error: "malformed body" }, cors);
        return;
      }
      const body = parseReceiptsRequest(raw);
      if (body === null) {
        send(res, 400, { error: "malformed receipts request" }, cors);
        return;
      }
      const settled = await handleReceipts({
        store, clock, ids, ...options.adNetworks,
        onResult: (result) => console.info("[ads:receipt]", JSON.stringify(result)),
      }, auth.uid, body);
      // Where each placed card was shown (adPlaces.ts), after settlement and outside it: a
      // failure here never costs a receipt.
      const placed = placeViewRows(auth.uid, body.receipts.filter((receipt) => settled.acked.includes(receipt.receiptId)), clock.now());
      if (placed.length > 0 && store.adPlaceViews !== undefined) await store.adPlaceViews.record(placed).catch(() => undefined);
      send(res, 200, settled, cors);
      return;
    }

    if (path === "/v1/reports" && req.method === "POST") {
      let raw: unknown;
      try {
        raw = JSON.parse(await readBody(req));
      } catch {
        send(res, 400, { error: "malformed body" }, cors);
        return;
      }
      const body = parseReportRequest(raw);
      if (body === null) {
        send(res, 400, { error: "malformed report" }, cors);
        return;
      }
      // Every account can file, including anonymous installs, so a day's reports are capped.
      if (await store.bumpRequestCount(`reports:${auth.uid}`, Math.floor(clock.now() / 86_400_000) * 86_400_000) > 20) {
        send(res, 429, { error: "rate-limited" }, cors);
        return;
      }
      send(res, 200, await handleSubmitReport({ store, clock, ids }, auth.uid, body), cors);
      return;
    }

    /* ── Editor activity ────────────────────────────────────────────── */

    if (path === "/v1/activity" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseActivity(raw);
      if (body === null) {
        send(res, 400, { error: "malformed activity" }, cors);
        return;
      }
      await recordActivity({ store, clock }, auth.uid, body);
      // No body worth returning: the client is reporting, not asking. `{ ok: true }`
      // rather than 204 so the response parses the same way every other one does.
      send(res, 200, { ok: true }, cors);
      return;
    }

    /* ── First-session milestones ───────────────────────────────────── */

    // How an editor's assistant turns ended, per model: counts only, no account attached.
    if (path === "/v1/model-outcomes" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const items = parseModelOutcomes(raw);
      if (items === null) {
        send(res, 400, { error: "malformed outcomes" }, cors);
        return;
      }
      await recordModelOutcomes({ store, clock }, items);
      send(res, 200, { ok: true }, cors);
      return;
    }

    /* ── Desktop feature use ("Help improve ADCode") ─────────────────── */
    if (path === "/v1/app-usage" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const report = parseAppUsage(raw, clock.now());
      if (report === null) { send(res, 400, { error: "malformed usage" }, cors); return; }
      // Authenticated so strangers cannot flood it; the account is never stored with the counts.
      if (await store.bumpRequestCount(`app-usage:${auth.uid}`, Date.parse(`${report.day}T00:00:00Z`)) > 3) { send(res, 429, { error: "rate-limited" }, cors); return; }
      if (options.appUsage) await options.appUsage.add(report);
      send(res, 200, { ok: true }, cors);
      return;
    }

    /*
     * Milestones and, since 2.6.3, retention events ride the same flush. Either list may be
     * absent but not both; a malformed one refuses the request, which the editor treats as
     * "drop this batch" rather than "retry".
     */
    if (path === "/v1/milestones" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
      const hasMilestones = Array.isArray(body["milestones"]) && body["milestones"].length > 0;
      const items = hasMilestones ? parseMilestones(raw) : [];
      const events: RetentionEvent[] | null = body["events"] === undefined ? [] : parseRetentionEvents(body["events"]);
      // Activation events (activation.ts) ride under their own key, so an older service skips
      // them rather than refusing the batch; this one checks them as strictly as the rest.
      const activation: ActivationEvent[] | null = body["activation"] === undefined ? [] : parseActivationEvents(body["activation"]);
      if (items === null || events === null || activation === null || (items.length === 0 && events.length === 0 && activation.length === 0)) {
        send(res, 400, { error: "malformed milestones" }, cors);
        return;
      }
      if (items.length > 0) await recordMilestones({ store, clock }, auth.uid, items);
      // Over the daily request budget the events are dropped, not refused: a refusal would
      // only make the editor send them again.
      if (events.length + activation.length > 0 && options.retention
        && await store.bumpRequestCount(`retention:${auth.uid}`, Math.floor(clock.now() / 86_400_000) * 86_400_000) <= RETENTION_LIMITS.requestsPerDay) {
        await options.retention.record(auth.uid, clock.now(), clampEvents<StoredEvent>([...events, ...activation], clock.now()));
      }
      send(res, 200, { ok: true }, cors);
      return;
    }

    if (path === "/v1/activity" && req.method === "GET") {
      send(
        res,
        200,
        await readActivity({ store, clock }, auth.uid, daysFrom(url, ACTIVITY_LIMITS.defaultDays)),
        cors,
      );
      return;
    }

    /* ── Your invite ────────────────────────────────────────────────── */

    if (path === "/v1/referrals" && (req.method === "GET" || req.method === "PATCH")) {
      try {
        if (req.method === "GET") {
          send(res, 200, await readMyReferrals(referralDeps, auth.uid), cors);
          return;
        }
        const raw = await jsonBodyOr400();
        if (raw === undefined) return;
        const showName = parseShowName(raw);
        if (showName === null) {
          send(res, 400, { error: "malformed change" }, cors);
          return;
        }
        send(res, 200, await setShowName(referralDeps, auth.uid, showName), cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    if (path === "/v1/referrals/claim" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseClaim(raw);
      if (body === null) {
        send(res, 400, { error: "malformed claim" }, cors);
        return;
      }
      try {
        const outcome = await claimReferral(referralDeps, auth.uid, body);
        if (outcome.ok) send(res, 200, outcome, cors);
        else send(res, 409, { error: outcome.error }, cors);
      } catch (error) {
        if (!referralsUnavailable(error)) throw error;
      }
      return;
    }

    /* ── Advertiser portal ──────────────────────────────────────────── */

    const advertiserDeps = { store, clock, ids };

    /** Unwraps an Outcome onto the wire, mapping refusals to status codes. */
    const settle = <T>(result: Outcome<T>): void => {
      if (result.ok) send(res, 200, result.value, cors);
      else send(res, ADVERTISER_STATUS[result.error], { error: result.error }, cors);
    };

    if (path === "/v1/portal/limits" && req.method === "GET") {
      send(res, 200, PORTAL_LIMITS, cors);
      return;
    }

    if (path === "/v1/portal/advertiser" && req.method === "GET") {
      settle(await getMyAdvertiser(advertiserDeps, auth.uid));
      return;
    }

    if (path === "/v1/portal/advertiser" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseCreateAdvertiser(raw);
      if (body === null) {
        send(res, 400, { error: "malformed advertiser" }, cors);
        return;
      }
      const created = await createAdvertiser(advertiserDeps, auth.uid, body);
      // Who brought them, if a valid invite did. Never able to fail the sign-up.
      if (created.ok) await attributeAdvertiser(referralDeps, created.value.advertiserId, [auth.uid], body.ref);
      settle(created);
      return;
    }

    if (path === "/v1/portal/campaigns" && req.method === "GET") {
      settle(await listCampaigns(advertiserDeps, auth.uid));
      return;
    }

    if (path === "/v1/portal/series" && req.method === "GET") {
      settle(await campaignSeries(advertiserDeps, auth.uid, daysFrom(url, 30)));
      return;
    }

    if (path === "/v1/portal/campaigns" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseCampaign(raw);
      if (body === null) {
        send(res, 400, { error: "malformed campaign" }, cors);
        return;
      }
      settle(await createCampaign(advertiserDeps, auth.uid, body));
      return;
    }

    const campaignStatus = /^\/v1\/portal\/campaigns\/([^/]+)\/status$/.exec(path);
    if (campaignStatus !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;

      const next = (raw as Record<string, unknown>)["status"];
      if (next !== "active" && next !== "paused" && next !== "ended") {
        send(res, 400, { error: "malformed status" }, cors);
        return;
      }
      // Why it stopped, one tap from a fixed list; anything else is no answer, never an error.
      const reason = (raw as Record<string, unknown>)["reason"];

      settle(
        await setCampaignStatus(
          advertiserDeps,
          auth.uid,
          decodeURIComponent(campaignStatus[1] ?? ""),
          next,
          isStopReason(reason) ? reason : null,
        ),
      );
      return;
    }

    const budgetMove = /^\/v1\/portal\/campaigns\/([^/]+)\/move-budget$/.exec(path);
    if (budgetMove !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseBudgetMove(decodeURIComponent(budgetMove[1] ?? ""), raw);
      if (body === null) {
        send(res, 400, { error: "malformed budget move" }, cors);
        return;
      }
      settle(await moveCampaignBudget(advertiserDeps, auth.uid, body));
      return;
    }

    const campaignCreatives = /^\/v1\/portal\/campaigns\/([^/]+)\/creatives$/.exec(path);
    if (campaignCreatives !== null && req.method === "GET") {
      settle(
        await listCreatives(advertiserDeps, auth.uid, decodeURIComponent(campaignCreatives[1] ?? "")),
      );
      return;
    }

    /*
     * The match as this advertiser stands with it: the public offer, and whether a deposit of
     * theirs has already been matched. Read from their own orders, so the billing page can
     * say "your first $50 is matched" only to somebody it still applies to.
     */
    if (path === "/v1/portal/offer" && req.method === "GET") {
      const offer = publicOffer(await readAdvertiserOffer(store.advertiserOffer), clock.now());
      const advertiser = await store.advertiserForOwner(auth.uid);
      const matched = advertiser === null ? [] : (await store.listCreditOrders(advertiser.advertiserId)).filter((order) => isBonusOrder(order.orderId) && order.status === "paid");
      send(res, 200, {
        ...offer,
        matched: matched.length > 0,
        matchedMicros: matched.reduce((total, order) => total + order.amountMicros, 0n).toString(),
      }, { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/portal/checkout" && req.method === "POST") {
      if (payments === undefined) {
        send(res, 503, { error: "payments not configured" }, cors);
        return;
      }

      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const fields = raw as Record<string, unknown>;
      const outcome = await createCreditCheckout({ store, payments, clock, ids, siteOrigin }, auth.uid, {
        amountMicros: fields["amountMicros"],
        billingCountry: fields["billingCountry"],
        email: fields["email"],
      });
      if (!outcome.ok) {
        send(res, outcome.status, { error: outcome.error }, cors);
        return;
      }
      send(res, 200, outcome.value, cors);
      return;
    }

    if (path === "/v1/portal/creatives" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parseCreative(raw);
      if (body === null) {
        send(res, 400, { error: "malformed creative" }, cors);
        return;
      }
      settle(await createCreative(advertiserDeps, auth.uid, body, requestOrigin(req)));
      return;
    }

    if (path === "/v1/notices" && req.method === "GET") {
      const notices = await store.listNotices({ activeOnly: true });
      send(res, 200, { notices }, cors);
      return;
    }

    // A partner card (Zeekend or Imprezia) the signed-in app saw counted: the admin-set rate (for
    // the country the edge places this request in) to this account, once per card, capped per day across partners (networkImpressions.ts).
    if (path === "/v1/sponsored/earn" && req.method === "POST") {
      let raw: unknown = null;
      try { raw = JSON.parse(await readBody(req)); } catch { send(res, 400, { error: "invalid-body" }, cors); return; }
      const now = clock.now();
      // Only verified accounts are paid for cards unless the administrator says otherwise (adSafety.ts):
      // an anonymous account costs nothing to make, so it cannot be what a card's money rests on.
      if ((await readAdSafety(store.adSafety)).cardsNeedVerifiedEmail && (await store.getUser(auth.uid))?.emailVerified !== true) {
        send(res, 200, { credited: false, reason: "verify", message: UNVERIFIED_CARD_MESSAGE }, { ...cors, "cache-control": "no-store" });
        return;
      }
      // Integrity guards (adIntegrity.ts): per-conversation volume, the 25-35 s timer signature, a per-account
      // daily ceiling, and a network whose breaker is open. Fails open on database errors, never on a corrupt breaker.
      const claimed = parseNetworkImpression(raw);
      // Proof that the card was served, and signs of scripted or farmed traffic (adTraffic.ts).
      // Log-only until an administrator enforces a rule in Ad safety.
      let trafficReview = false;
      if (claimed !== null) {
        const safety = await readAdSafety(store.adSafety);
        const ip = firstHeader(req.headers["cf-connecting-ip"]) ?? firstHeader(req.headers["x-forwarded-for"])?.split(",")[0]?.trim();
        const verdict = await assessTraffic({
          settings: safety.traffic,
          ...(store.cardProofs === undefined ? {} : { proofs: store.cardProofs }),
          ...(store.trafficSignals === undefined ? {} : { signals: store.trafficSignals }),
          bump: (key, windowStart) => store.bumpRequestCount(key, windowStart),
        }, {
          uid: auth.uid,
          network: claimed.network,
          cardUuid: claimed.network === "imprezia" ? claimed.slotId.slice(IMPREZIA_CARD_PREFIX.length) : null,
          networkHash: connectionHash(connectionOf(ip), trafficKey()),
          userAgent: firstHeader(req.headers["user-agent"]) ?? null,
          edge: edgeNetwork(req),
          now,
        });
        trafficReview = verdict.review;
        if (verdict.refuse && !verdict.review) { send(res, 200, { credited: false, reason: "traffic", message: TRAFFIC_MESSAGE }, { ...cors, "cache-control": "no-store" }); return; }
      }
      if (claimed !== null) {
        const decision = await checkClaim(adIntegrity, {
          uid: auth.uid, network: claimed.network, conversation: parseConversationId(raw),
          country: firstHeader(req.headers["cf-ipcountry"]) ?? null, now,
        });
        if (!decision.allow) {
          // A timer's beat or a conversation past its hourly cap counts toward the day's too-fast
          // refusals, like the per-minute pace does, so a timer ends in the earnings review too.
          if ((decision.reason === "timer-signature" || decision.reason === "conversation-hourly-cap") && store.earningReviews !== undefined) {
            const dayStart = Math.floor(now / 86_400_000) * 86_400_000;
            const refused = await store.bumpRequestCount(`card-too-fast:${auth.uid}`, dayStart).catch(() => 0);
            if (refused === TOO_FAST_PER_DAY) await reviewAccount({ reviews: store.earningReviews, getUser: (id) => store.getUser(id), now }, auth.uid, { reasons: ["too-fast"] });
          }
          send(res, 200, { credited: false, reason: decision.reason, message: decision.message }, { ...cors, "cache-control": "no-store" });
          return;
        }
      }
      const reviews = store.earningReviews;
      // Held accounts earn nothing new; the day's first card (and the one past the custom-domain
      // threshold, and a day of cards sent too fast) is when an account is looked at (earningReview.ts).
      const review = reviews === undefined ? undefined : {
        held: () => earningsHeld(reviews, auth.uid),
        assess: async ({ cardsToday, tooFast }: { cardsToday?: number; tooFast?: boolean }) => isHeld(await reviewAccount(
          { reviews, getUser: (id) => store.getUser(id), now },
          auth.uid,
          { ...(cardsToday === undefined ? {} : { cardsToday }), ...(tooFast === true ? { reasons: ["too-fast" as const] } : {}) },
        )),
      };
      // Too many earning accounts on one connection, enforced: this account joins the earnings
      // review (which then refuses its cards) and this card pays nothing.
      if (trafficReview) {
        if (reviews !== undefined) await reviewAccount({ reviews, getUser: (id) => store.getUser(id), now }, auth.uid, { softReasons: ["shared-network"] });
        send(res, 200, { credited: false, reason: "review", message: HELD_MESSAGE }, { ...cors, "cache-control": "no-store" });
        return;
      }
      const outcome = await creditNetworkImpression({
        adNetworks: store.adNetworks,
        bumpDailyCount: (key, dayStart) => store.bumpRequestCount(key, dayStart),
        now,
        servesTestCards: (config) => servesTestCards({ store, ...options.adNetworks }, config),
        ...(review === undefined ? {} : { review }),
        country: edgeCountry(req),
      }, auth.uid, raw);
      send(res, outcome.credited || outcome.reason !== "invalid" ? 200 : 400, outcome, { ...cors, "cache-control": "no-store" });
      return;
    }

    // What a Zeekend card pays this person where they are now, for Earnings (networkImpressions.ts). Only
    // their own country's rate and cap: never the table, and never what ADCode earns.
    if (path === "/v1/sponsored/rate" && req.method === "GET") {
      send(res, 200, await sponsoredCardRate(store.adNetworks, edgeCountry(req)), { ...cors, "cache-control": "no-store" });
      return;
    }

    if (path === "/v1/balance" && req.method === "GET") {
      send(res, 200, await handleBalance(store, auth.uid), cors);
      return;
    }

    // Ad earnings into AI credits (earningsConversionRoutes.ts). Money moves: never cached.
    if (path === "/v1/earnings/convert" && req.method === "GET") {
      const result = await handleConversionQuote(store, auth.uid, clock.now());
      send(res, result.status, result.body, { ...cors, "cache-control": "no-store" });
      return;
    }
    if (path === "/v1/earnings/convert" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const result = await handleConvertEarnings(store, auth.uid, raw, clock.now());
      send(res, result.status, result.body, { ...cors, "cache-control": "no-store" });
      return;
    }

    /*
     * Cash out.
     *
     * One GET returns the whole screen - the rules, whether they pass, the details on
     * file and every past request - because they are read together and a page that
     * fetches them separately renders in four stages, each of which briefly says
     * something untrue about whether you can be paid.
     */
    if (path === "/v1/payouts" && req.method === "GET") {
      send(res, 200, await readPayouts(payoutDeps, auth.uid), cors);
      return;
    }

    if (path === "/v1/payouts/profile" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const body = parsePayoutProfile(raw);
      if (body === null) {
        send(res, 400, { error: "malformed payout details" }, cors);
        return;
      }
      const saved = await savePayoutProfile(payoutDeps, auth.uid, body);
      if (saved === null) {
        send(res, 400, { error: "payout corridor unavailable or details invalid" }, cors);
        return;
      }
      send(res, 200, saved, cors);
      return;
    }

    const withdrawalFailed = /^\/v1\/admin\/withdrawals\/([^/]+)\/failed$/.exec(path);
    if (withdrawalFailed !== null && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const note = parseDecisionNote(raw);
      if (note === null) {
        send(res, 400, { error: "malformed note" }, cors);
        return;
      }
      settlePayout(
        await markWithdrawalFailed(
          payoutDeps,
          auth.uid,
          decodeURIComponent(withdrawalFailed[1] ?? ""),
          note,
        ),
      );
      return;
    }

    if (path === "/v1/payout-corridors" && req.method === "GET") {
      const corridors = await store.listPayoutCorridors(true);
      send(
        res,
        200,
        {
          corridors: corridors.map(({ country, currency, requiredFields }) => ({
            country,
            currency,
            requiredFields,
          })),
        },
        cors,
      );
      return;
    }

    if (path === "/v1/withdrawals" && req.method === "POST") {
      const raw = await jsonBodyOr400();
      if (raw === undefined) return;
      const amountMicros = parseWithdrawalAmount(raw);
      if (amountMicros === null) {
        send(res, 400, { error: "invalid-amount" }, cors);
        return;
      }
      settlePayout(await requestWithdrawal(payoutDeps, auth.uid, amountMicros));
      return;
    }

    const cancelRequest = /^\/v1\/withdrawals\/([^/]+)\/cancel$/.exec(path);
    if (cancelRequest !== null && req.method === "POST") {
      settlePayout(
        await cancelWithdrawal(payoutDeps, auth.uid, decodeURIComponent(cancelRequest[1] ?? "")),
      );
      return;
    }

    if (path === "/v1/ledger" && req.method === "GET") {
      send(res, 200, await handleLedger(store, auth.uid, pageFrom(url)), cors);
      return;
    }

    if (path === "/v1/config" && req.method === "GET") {
      send(res, 200, await handleConfig(store), cors);
      return;
    }

    send(res, 404, { error: "not found" }, cors);
  };

  return handle;
}

/**
 * The routing above, listening on a loopback socket.
 *
 * This is what the test suite and `cli.ts` use. It is a thin wrapper by design: anything
 * that lives here rather than in `createRequestHandler` is behaviour the deployed service
 * would not have.
 */
export async function createApiServer(options: ApiOptions = {}): Promise<ApiServer> {
  const handle = createRequestHandler(options);

  const server = createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) send(res, 500, { error: "internal" });
    });
  });

  await new Promise<void>((resolve) => server.listen(options.port ?? 0, "127.0.0.1", resolve));

  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;

  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}
