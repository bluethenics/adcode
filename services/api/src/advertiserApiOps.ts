/**
 * What the advertiser API can do, once: the REST routes (advertiserApi.ts) and the MCP tools
 * (advertiserApiMcp.ts) both call these, so the two can never disagree.
 *
 * Every operation runs as the key's owner through the same functions the portal calls
 * (advertisers.ts): ownership, the creative review in Ad safety, and "a campaign goes live only
 * with its whole budget reserved from paid credits" are those functions' rules, not copies of them.
 * Nothing here moves money. There is no operation that tops up, pays, refunds or touches a key.
 */
import {
  campaignSeries,
  createCampaign,
  createCreative,
  listCampaigns,
  listCreatives,
  setCampaignStatus,
  type AdvertiserError,
  type CampaignView,
  type Outcome,
} from "./advertisers.ts";
import { AD_PLACES, AD_PLACE_LABEL } from "./adPlaces.ts";
import { readAdSafety } from "./adSafety.ts";
import { isBonusOrder } from "./advertiserOffer.ts";
import type { AdvertiserApiStore, ApiScope, CampaignPatch } from "./advertiserApiStore.ts";
import type { KeyPrincipal } from "./advertiserApiKeys.ts";
import { CLICK_ID, newClickId } from "./advertiserClicks.ts";
import { parseCampaign, parseCreative } from "./contract.ts";
import { utcDay } from "./day.ts";
import type { CampaignRecord, Clock, IdGen, Store } from "./store.ts";

export const ATTRIBUTION_WINDOW_MS = 30 * 86_400_000;
export const CLOCK_SKEW_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
export const MAX_REPORT_DAYS = 366;
export const MAX_FILTER_VALUES = 100;
export const MAX_CONVERSION_PAGE = 1000;
export const MAX_CSV_ROWS = 10_000;

export interface OpContext {
  store: Store;
  api: AdvertiserApiStore<CampaignRecord>;
  clock: Clock;
  ids: IdGen;
  /** The service's own origin, for artwork an operation stores (assets.ts). */
  origin: string;
  principal: KeyPrincipal;
}

export type OpResult =
  | { ok: true; status: number; value: unknown }
  | { ok: false; status: number; error: string; message: string };

const done = (value: unknown, status = 200): OpResult => ({ ok: true, status, value });
export const refuse = (status: number, error: string, message: string): OpResult => ({ ok: false, status, error, message });

/** The portal's refusals, in the API's words. Another advertiser's campaign is "not found", never "forbidden". */
const REFUSAL: Record<AdvertiserError, [number, string, string]> = {
  "no-advertiser": [403, "account_unavailable", "This key's advertiser account is not available."],
  "already-advertiser": [409, "conflict", "That account already exists."],
  suspended: [403, "account_unavailable", "This advertiser account is suspended."],
  "not-found": [404, "not_found", "No such campaign on this account."],
  "insufficient-funds": [402, "insufficient_funds", "The campaign's remaining budget is more than the account's unreserved paid balance. Add credits on the website (the API cannot), or lower the budget while paused."],
  "no-approved-creative": [409, "no_approved_card", "The campaign has no approved card yet. Add one, and wait for review if it is held."],
  "invalid-state": [409, "invalid_state", "The campaign cannot do that in its current state (an ended campaign stays ended)."],
  "exceeds-unspent": [409, "conflict", "More than the campaign has left unspent."],
  "budget-limit": [409, "conflict", "Past the largest budget a campaign may carry."],
};

function settle<T>(outcome: Outcome<T>, map: (value: T) => unknown = (value) => value, status = 200): OpResult {
  if (outcome.ok) return done(map(outcome.value), status);
  const [code, error, message] = REFUSAL[outcome.error];
  return refuse(code, error, message);
}

const deps = (ctx: OpContext) => ({ store: ctx.store, clock: ctx.clock, ids: ctx.ids });
const uid = (ctx: OpContext): string => ctx.principal.key.ownerUid;

/* ── Account ─────────────────────────────────────────────────────────────── */

export async function getAccount(ctx: OpContext): Promise<OpResult> {
  const { advertiser, key } = ctx.principal;
  return done({
    advertiserId: advertiser.advertiserId,
    name: advertiser.name,
    status: advertiser.status,
    fundedMicros: advertiser.fundedMicros.toString(),
    reservedMicros: advertiser.reservedMicros.toString(),
    availableMicros: (advertiser.fundedMicros - advertiser.reservedMicros).toString(),
    key: { keyId: key.keyId, name: key.name, prefix: key.displayPrefix, scopes: [...key.scopes], mode: key.mode },
  });
}

export async function getBilling(ctx: OpContext): Promise<OpResult> {
  const { advertiser } = ctx.principal;
  const orders = await ctx.store.listCreditOrders(advertiser.advertiserId);
  return done({
    currency: "USD",
    fundedMicros: advertiser.fundedMicros.toString(),
    reservedMicros: advertiser.reservedMicros.toString(),
    availableMicros: (advertiser.fundedMicros - advertiser.reservedMicros).toString(),
    // What was paid and when. No payment ids, emails or checkout links: a key is not a sign-in.
    deposits: orders
      .filter((order) => order.status !== "pending" && order.status !== "checkout_created")
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 200)
      .map((order) => ({ kind: isBonusOrder(order.orderId) ? "match" : "deposit", amountMicros: order.amountMicros.toString(), status: order.status, createdAt: new Date(order.createdAt).toISOString() })),
    topUp: "Credits are added on the website only (/portal/billing). No API key can add credits or change how you pay.",
  });
}

export async function listPlacements(ctx: OpContext): Promise<OpResult> {
  const safety = await readAdSafety(ctx.store.adSafety);
  return done({
    placements: AD_PLACES.map((id) => ({ id, label: AD_PLACE_LABEL[id], on: !safety.placesOff.includes(id) })),
    note: "Cards are shown in every place that is on; a campaign cannot be limited to one place yet.",
  });
}

/* ── Campaigns ───────────────────────────────────────────────────────────── */

export async function listCampaignsOp(ctx: OpContext): Promise<OpResult> {
  return settle(await listCampaigns(deps(ctx), uid(ctx)), (campaigns) => ({ campaigns }));
}

async function ownCampaign(ctx: OpContext, campaignId: string): Promise<CampaignView | null> {
  const listed = await listCampaigns(deps(ctx), uid(ctx));
  return listed.ok ? listed.value.find((campaign) => campaign.campaignId === campaignId) ?? null : null;
}

export async function getCampaign(ctx: OpContext, campaignId: string): Promise<OpResult> {
  const campaign = await ownCampaign(ctx, campaignId);
  if (campaign === null) return refuse(404, "not_found", "No such campaign on this account.");
  const cards = await listCreatives(deps(ctx), uid(ctx), campaignId);
  return settle(cards, (list) => ({ campaign, cards: list }));
}

export async function createCampaignOp(ctx: OpContext, raw: unknown): Promise<OpResult> {
  const body = parseCampaign(raw);
  if (body === null) return refuse(400, "invalid_request", "A campaign needs name (1-80 characters), cpmMicros and budgetMicros (whole micro-dollars as strings, inside the limits on /portal) and targetTags (an array, may be empty).");
  // Created paused, as on the website: money is committed only when it is resumed.
  return settle(await createCampaign(deps(ctx), uid(ctx), body), (campaign) => ({ campaign }), 201);
}

const PATCHABLE = new Set(["name", "cpmMicros", "budgetMicros", "targetTags"]);

/** Name, bid, budget and tags, while the campaign is paused. Each change passes the website's own validation. */
export async function updateCampaign(ctx: OpContext, campaignId: string, raw: unknown): Promise<OpResult> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return refuse(400, "invalid_request", "Send a JSON object with any of name, cpmMicros, budgetMicros, targetTags.");
  const fields = Object.keys(raw);
  if (fields.length === 0 || fields.some((field) => !PATCHABLE.has(field))) return refuse(400, "invalid_request", "Only name, cpmMicros, budgetMicros and targetTags can change.");
  const current = await ctx.store.getCampaign(campaignId);
  if (current === null || current.advertiserId !== ctx.principal.advertiser.advertiserId) return refuse(404, "not_found", "No such campaign on this account.");
  if (current.status !== "paused") return refuse(409, "invalid_state", "Pause the campaign before changing it; an active campaign's budget is held against your balance.");
  const merged = parseCampaign({
    name: current.name, cpmMicros: current.cpmMicros.toString(), budgetMicros: current.budgetMicros.toString(), targetTags: current.targetTags,
    ...(raw as Record<string, unknown>),
  });
  if (merged === null) return refuse(400, "invalid_request", "That change is outside the campaign limits (name 1-80 characters, cpm and budget as whole micro-dollar strings inside the limits).");
  const patch: CampaignPatch = { name: merged.name, cpmMicros: BigInt(merged.cpmMicros), budgetMicros: BigInt(merged.budgetMicros), targetTags: merged.targetTags };
  if (patch.budgetMicros < await ctx.store.getSpend(campaignId)) return refuse(409, "budget_below_spend", "The budget cannot be less than what the campaign has already spent.");
  const updated = await ctx.api.updatePausedCampaign(ctx.principal.advertiser.advertiserId, campaignId, patch);
  if (updated === null) return refuse(409, "invalid_state", "The campaign was resumed or ended meanwhile; pause it and try again.");
  const campaign = await ownCampaign(ctx, campaignId);
  return done({ campaign });
}

export async function setStatus(ctx: OpContext, campaignId: string, next: "active" | "paused"): Promise<OpResult> {
  return settle(await setCampaignStatus(deps(ctx), uid(ctx), campaignId, next, null), (campaign) => ({ campaign }));
}

export async function listCards(ctx: OpContext, campaignId: string): Promise<OpResult> {
  return settle(await listCreatives(deps(ctx), uid(ctx), campaignId), (cards) => ({ cards }));
}

/** A card, held for review or approved exactly as one made on the website would be. */
export async function createCard(ctx: OpContext, campaignId: string, raw: unknown): Promise<OpResult> {
  const body = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? parseCreative({ ...(raw as Record<string, unknown>), campaignId }) : null;
  if (body === null) return refuse(400, "invalid_request", "A card needs advertiser, headline, optional body, clickUrl (https) and logoLight and logoDark (https URLs or small PNG, JPEG or WebP data URLs).");
  return settle(await createCreative(deps(ctx), uid(ctx), body, ctx.origin), (card) => ({
    card,
    review: card.status === "pending" ? "Held for review before it can be shown. It goes live once approved." : "Approved.",
  }), 201);
}

/* ── Reporting ───────────────────────────────────────────────────────────── */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const dayStart = (day: string): number => Date.parse(`${day}T00:00:00.000Z`);

/** `from`/`to` as inclusive UTC days: the last 30 by default, at most 366. */
export function parseRange(from: string | null, to: string | null, now: number): { from: string; to: string; since: number; until: number } | string {
  const today = utcDay(now);
  const end = to ?? today;
  const start = from ?? utcDay(dayStart(end) - 29 * DAY_MS);
  if (!DAY.test(start) || !DAY.test(end) || Number.isNaN(dayStart(start)) || Number.isNaN(dayStart(end)) || utcDay(dayStart(start)) !== start || utcDay(dayStart(end)) !== end) return "from and to are UTC days, YYYY-MM-DD.";
  if (start > end) return "from is after to.";
  if ((dayStart(end) - dayStart(start)) / DAY_MS + 1 > MAX_REPORT_DAYS) return `At most ${MAX_REPORT_DAYS} days at a time.`;
  return { from: start, to: end, since: dayStart(start), until: dayStart(end) + DAY_MS };
}

export interface DeliveryParams {
  from: string | null;
  to: string | null;
  groupBy: string | null;
  campaignIds: string[];
}

export interface DeliveryRow {
  day: string;
  campaignId: string;
  campaignName: string | null;
  cardId?: string | null;
  cardHeadline?: string | null;
  impressions: number;
  clicks: number;
  spendMicros: string;
  ctr: number | null;
  conversions: number;
  conversionValueMicros: string;
}

export const DELIVERY_COLUMNS = [
  { id: "day", label: "Day (UTC)", unit: "date" },
  { id: "campaignId", label: "Campaign ID", unit: "id" },
  { id: "campaignName", label: "Campaign", unit: "text" },
  { id: "cardId", label: "Card ID", unit: "id", groupBy: "card" },
  { id: "cardHeadline", label: "Card", unit: "text", groupBy: "card" },
  { id: "impressions", label: "Verified views", unit: "count" },
  { id: "clicks", label: "Clicks", unit: "count" },
  { id: "spendMicros", label: "Spend (USD micros)", unit: "micros" },
  { id: "ctr", label: "Click-through rate", unit: "ratio" },
  { id: "conversions", label: "Conversions", unit: "count" },
  { id: "conversionValueMicros", label: "Conversion value (micros)", unit: "micros" },
] as const;

/**
 * Views, clicks and spend per UTC day and campaign (or card), with conversions beside them.
 *
 * By campaign these are the portal's own numbers - the same `seriesForAdvertiser` its charts read.
 * By card they come from the same receipts with the same filter, split one level further, and add up
 * to the campaign rows (scripts/check-advertiser-api-sql.mjs proves it). Placement and country are
 * refused rather than estimated: billed views do not record either yet.
 */
export async function deliveryReport(ctx: OpContext, params: DeliveryParams): Promise<OpResult> {
  const groupBy = params.groupBy ?? "campaign";
  if (groupBy === "placement" || groupBy === "country") {
    return refuse(400, "unsupported_group_by", "Billed views do not record placement or country yet, so ADCode does not report them rather than estimate. Use groupBy=campaign or groupBy=card.");
  }
  if (groupBy !== "campaign" && groupBy !== "card") return refuse(400, "invalid_request", "groupBy is campaign or card.");
  if (params.campaignIds.length > MAX_FILTER_VALUES) return refuse(400, "invalid_request", `At most ${MAX_FILTER_VALUES} campaignId filters.`);
  const range = parseRange(params.from, params.to, ctx.clock.now());
  if (typeof range === "string") return refuse(400, "invalid_request", range);
  const advertiserId = ctx.principal.advertiser.advertiserId;

  const campaigns = await ctx.store.campaignsForAdvertiser(advertiserId);
  const names = new Map(campaigns.map((campaign) => [campaign.campaignId, campaign.name]));
  const wanted = params.campaignIds.length === 0 ? null : new Set(params.campaignIds);

  interface Bucket { day: string; campaignId: string; cardId: string | null; impressions: number; clicks: number; spent: bigint; conversions: number; value: bigint }
  const buckets = new Map<string, Bucket>();
  const bucket = (day: string, campaignId: string, cardId: string | null): Bucket => {
    const key = `${day}\u0000${campaignId}\u0000${cardId ?? ""}`;
    let found = buckets.get(key);
    if (found === undefined) buckets.set(key, found = { day, campaignId, cardId, impressions: 0, clicks: 0, spent: 0n, conversions: 0, value: 0n });
    return found;
  };

  if (groupBy === "campaign") {
    const series = await campaignSeries(deps(ctx), uid(ctx), Math.ceil((ctx.clock.now() - range.since) / DAY_MS) + 1);
    if (!series.ok) return settle(series);
    for (const point of series.value) {
      if (point.day < range.from || point.day > range.to || (wanted !== null && !wanted.has(point.campaignId))) continue;
      const row = bucket(point.day, point.campaignId, null);
      row.impressions += point.impressions; row.clicks += point.clicks; row.spent += BigInt(point.spentMicros);
    }
  } else {
    for (const point of await ctx.api.deliveryByCard(advertiserId, range.since, range.until)) {
      if (wanted !== null && !wanted.has(point.campaignId)) continue;
      const row = bucket(point.day, point.campaignId, point.creativeId);
      row.impressions += point.impressions; row.clicks += point.clicks; row.spent += point.spentMicros;
    }
  }
  for (const count of await ctx.api.conversionCounts(advertiserId, range.since, range.until)) {
    if (count.campaignId === null || (wanted !== null && !wanted.has(count.campaignId)) || !names.has(count.campaignId)) continue;
    const row = bucket(count.day, count.campaignId, groupBy === "card" ? count.creativeId : null);
    row.conversions += count.conversions; row.value += count.valueMicros;
  }

  const headlines = new Map<string, string>();
  if (groupBy === "card") {
    const shown = new Set([...buckets.values()].map((row) => row.campaignId));
    for (const campaignId of shown) for (const card of await ctx.store.allCreativesForCampaign(campaignId)) headlines.set(card.creativeId, card.headline);
  }

  const ordered = [...buckets.values()].sort((a, b) => (a.day !== b.day ? (a.day < b.day ? -1 : 1) : a.campaignId !== b.campaignId ? (a.campaignId < b.campaignId ? -1 : 1) : (a.cardId ?? "") < (b.cardId ?? "") ? -1 : 1));
  const rows: DeliveryRow[] = ordered.map((row) => ({
    day: row.day,
    campaignId: row.campaignId,
    campaignName: names.get(row.campaignId) ?? null,
    ...(groupBy === "card" ? { cardId: row.cardId, cardHeadline: row.cardId === null ? null : headlines.get(row.cardId) ?? null } : {}),
    impressions: row.impressions,
    clicks: row.clicks,
    spendMicros: row.spent.toString(),
    ctr: row.impressions > 0 ? Math.round((row.clicks / row.impressions) * 10_000) / 10_000 : null,
    conversions: row.conversions,
    conversionValueMicros: row.value.toString(),
  }));
  const sum = <K extends "impressions" | "clicks" | "conversions">(key: K): number => rows.reduce((total, row) => total + row[key], 0);
  const impressions = sum("impressions"), clicks = sum("clicks");
  return done({
    version: 1,
    range: { from: range.from, to: range.to, timezone: "UTC" },
    groupBy,
    columns: DELIVERY_COLUMNS.filter((column) => !("groupBy" in column) || column.groupBy === groupBy).map(({ id, label, unit }) => ({ id, label, unit })),
    rows,
    totals: {
      impressions, clicks,
      spendMicros: rows.reduce((total, row) => total + BigInt(row.spendMicros), 0n).toString(),
      ctr: impressions > 0 ? Math.round((clicks / impressions) * 10_000) / 10_000 : null,
      conversions: sum("conversions"),
      conversionValueMicros: rows.reduce((total, row) => total + BigInt(row.conversionValueMicros), 0n).toString(),
    },
  });
}

export interface ConversionListParams {
  from: string | null;
  to: string | null;
  campaignIds: string[];
  eventTypes: string[];
  includeTest: boolean;
  limit: number | null;
  cursor: string | null;
  /** CSV reads up to MAX_CSV_ROWS in one go, with no cursor. */
  all: boolean;
}

const encodeCursor = (occurredAt: number, eventId: string): string => Buffer.from(JSON.stringify([occurredAt, eventId]), "utf8").toString("base64url");
function decodeCursor(cursor: string): { occurredAt: number; eventId: string } | null {
  if (cursor.length > 600) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
    if (Array.isArray(parsed) && parsed.length === 2 && Number.isSafeInteger(parsed[0]) && typeof parsed[1] === "string" && parsed[1].length <= 256) return { occurredAt: parsed[0] as number, eventId: parsed[1] };
  } catch { /* falls through */ }
  return null;
}

/** The conversions this account reported, newest first. Only ever this advertiser's rows. */
export async function listConversionsOp(ctx: OpContext, params: ConversionListParams): Promise<OpResult> {
  const range = parseRange(params.from, params.to, ctx.clock.now());
  if (typeof range === "string") return refuse(400, "invalid_request", range);
  if (params.campaignIds.length > MAX_FILTER_VALUES || params.eventTypes.length > MAX_FILTER_VALUES) return refuse(400, "invalid_request", `At most ${MAX_FILTER_VALUES} values per filter.`);
  const limit = params.all ? MAX_CSV_ROWS : params.limit ?? 200;
  if (!Number.isInteger(limit) || limit < 1 || (!params.all && limit > MAX_CONVERSION_PAGE)) return refuse(400, "invalid_request", `limit is 1-${MAX_CONVERSION_PAGE}.`);
  const after = params.cursor === null || params.all ? null : decodeCursor(params.cursor);
  if (params.cursor !== null && !params.all && after === null) return refuse(400, "invalid_request", "That cursor is not one this API gave.");
  const advertiserId = ctx.principal.advertiser.advertiserId;
  const rows = await ctx.api.listConversions(advertiserId, {
    since: range.since, until: range.until, includeTest: params.includeTest,
    campaignIds: params.campaignIds, eventTypes: params.eventTypes, limit: limit + 1, after,
  });
  const page = rows.slice(0, limit);
  const names = new Map((await ctx.store.campaignsForAdvertiser(advertiserId)).map((campaign) => [campaign.campaignId, campaign.name]));
  const last = page[page.length - 1];
  return done({
    range: { from: range.from, to: range.to, timezone: "UTC" },
    conversions: page.map((row) => ({
      eventId: row.eventId,
      eventType: row.eventType,
      occurredAt: new Date(row.occurredAt).toISOString(),
      receivedAt: new Date(row.receivedAt).toISOString(),
      clickId: row.clickId,
      campaignId: row.campaignId,
      campaignName: row.campaignId === null ? null : names.get(row.campaignId) ?? null,
      cardId: row.creativeId,
      valueMicros: row.valueMicros === null ? null : row.valueMicros.toString(),
      currency: row.currency,
      test: row.test,
    })),
    nextCursor: rows.length > limit && last !== undefined && !params.all ? encodeCursor(last.occurredAt, last.eventId) : null,
    truncated: params.all && rows.length > limit,
  });
}

/* ── Conversions in ──────────────────────────────────────────────────────── */

const EVENT_TYPE = /^[a-z][a-z0-9_]{0,63}$/;
const EVENT_ID = /^[\x21-\x7e]{1,256}$/;
const ISO_WITH_ZONE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * One conversion from the advertiser's server. Deduplicated on `eventId`, attributed to the click's
 * campaign and card, inside 30 days of the click. It is a report: it never bills, credits or refunds.
 */
export async function reportConversion(ctx: OpContext, raw: unknown): Promise<OpResult> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return refuse(400, "invalid_request", "Send a JSON object.");
  const fields = raw as Record<string, unknown>;
  const { clickId, eventType, eventId, occurredAt, valueMicros, currency } = fields;
  if (typeof clickId !== "string" || !CLICK_ID.test(clickId)) return refuse(400, "invalid_click_id", "clickId is the adcclid value from your landing page URL.");
  if (typeof eventType !== "string" || !EVENT_TYPE.test(eventType)) return refuse(400, "invalid_request", "eventType is snake_case, 1-64 characters, e.g. signup_completed.");
  if (typeof eventId !== "string" || !EVENT_ID.test(eventId)) return refuse(400, "invalid_request", "eventId is your own id for this event, 1-256 visible ASCII characters, the same on every retry.");
  if (typeof occurredAt !== "string" || !ISO_WITH_ZONE.test(occurredAt) || !Number.isFinite(Date.parse(occurredAt))) return refuse(400, "invalid_request", "occurredAt is an ISO 8601 time with a zone, e.g. 2026-12-06T15:04:05Z.");
  let value: bigint | null = null;
  let money: string | null = null;
  if (valueMicros !== undefined && valueMicros !== null) {
    if (typeof valueMicros !== "string" || !/^\d{1,16}$/.test(valueMicros) || BigInt(valueMicros) > 1_000_000_000_000_000n) return refuse(400, "invalid_request", "valueMicros is a whole number of micro-units as a string, e.g. \"49000000\" for 49.00.");
    if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) return refuse(400, "invalid_request", "A value needs its currency, an ISO 4217 code such as USD.");
    value = BigInt(valueMicros);
    money = currency;
  } else if (currency !== undefined && currency !== null) {
    return refuse(400, "invalid_request", "currency is only sent with valueMicros.");
  }

  const test = ctx.principal.key.mode === "test";
  if (test && !clickId.startsWith("tc1_")) return refuse(403, "test_mode_key", "A test key reports conversions on test clicks only (POST /v1/advertiser-api/test-clicks). Use a live key for real clicks.");
  if (!test && clickId.startsWith("tc1_")) return refuse(403, "test_click", "That is a test click. Report it with a test key.");

  const now = ctx.clock.now();
  const outcome = await ctx.api.recordConversion({
    advertiserId: ctx.principal.advertiser.advertiserId, test, keyId: ctx.principal.key.keyId,
    clickId, eventId, eventType, occurredAt: Date.parse(occurredAt), receivedAt: now,
    valueMicros: value, currency: money, windowMs: ATTRIBUTION_WINDOW_MS, skewMs: CLOCK_SKEW_MS,
  });
  switch (outcome.result) {
    case "recorded": return done({ accepted: true, deduped: false, campaignId: outcome.campaignId, test });
    case "deduped": return done({ accepted: true, deduped: true, campaignId: outcome.campaignId, test });
    case "conflict": return refuse(409, "duplicate_event_id", "That eventId was already reported on a different click. Do not retry; use a new eventId for a new event.");
    case "unknown_click": return refuse(404, "unknown_click", "No click with that id on this account. Click ids come from the adcclid parameter on your landing page.");
    case "outside_window": return refuse(422, "outside_attribution_window", "occurredAt must be after the click and within 30 days of it, and not in the future.");
  }
}

/** A test click for a test key, so an integration can be checked end to end without real traffic. */
export async function createTestClick(ctx: OpContext): Promise<OpResult> {
  if (ctx.principal.key.mode !== "test") return refuse(403, "live_key", "Test clicks are made with a test key (adcadv_test_...).");
  const clickId = newClickId(true);
  await ctx.api.createTestClick(ctx.principal.advertiser.advertiserId, clickId, ctx.clock.now());
  return done({ clickId, test: true, note: "Report conversions on this id with the same test key within 30 days. Test conversions show only with includeTest=true and never touch live figures." }, 201);
}

/** Which scope each operation needs. Nothing needs two; nothing is reachable without one. */
export const OP_SCOPE = {
  getAccount: "read",
  getBilling: "read",
  listPlacements: "read",
  listCampaigns: "read",
  getCampaign: "read",
  listCards: "read",
  deliveryReport: "read",
  listConversions: "read",
  createCampaign: "manage",
  updateCampaign: "manage",
  pauseCampaign: "manage",
  resumeCampaign: "manage",
  createCard: "manage",
  reportConversion: "ingest",
  createTestClick: "ingest",
} as const satisfies Record<string, ApiScope>;
export type OpName = keyof typeof OP_SCOPE;

/** The only operations a test key may call; everything else reads or changes live data. */
export const TEST_KEY_OPS: ReadonlySet<OpName> = new Set<OpName>(["reportConversion", "createTestClick"]);
