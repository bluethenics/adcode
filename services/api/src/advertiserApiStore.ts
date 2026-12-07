/**
 * The advertiser API's persistence port (migration 20261206190000), and its in-memory twin.
 *
 * Optional on `Store`: while it is absent (a deploy ahead of the migration) every API route
 * answers 503 and the click redirect leaves card links exactly as they were.
 */
import { utcDay } from "./day.ts";
/**
 * The parts of a campaign and a receipt this store touches. store.ts names this file for its
 * `advertiserApi` port and passes its own CampaignRecord in, so nothing here imports store.ts:
 * that would be a cycle the dependency firewall refuses.
 */
export interface CampaignShape { campaignId: string; advertiserId: string; name: string; cpmMicros: bigint; budgetMicros: bigint; targetTags: string[]; status: string }
export interface ReceiptShape { campaignId: string; creativeId: string; outcome: string; costMicros: bigint; createdAt: number }

export const API_SCOPES = ["read", "manage", "ingest"] as const;
export type ApiScope = (typeof API_SCOPES)[number];
export type ApiKeyMode = "live" | "test";

export const isApiScope = (value: unknown): value is ApiScope => typeof value === "string" && (API_SCOPES as readonly string[]).includes(value);

export interface ApiKeyRecord {
  keyId: string;
  advertiserId: string;
  /** The signed-in owner who minted it; the key acts as them and stops when they stop owning the account. */
  ownerUid: string;
  name: string;
  /** What the list shows, e.g. `adcadv_Q3x9`. Never enough to use. */
  displayPrefix: string;
  /** SHA-256 of the whole secret, lowercase hex. The secret itself is never stored. */
  tokenHash: string;
  scopes: ApiScope[];
  mode: ApiKeyMode;
  createdAt: number;
  lastUsedAt: number | null;
  revokedAt: number | null;
}

export interface ClickInput {
  clickId: string;
  serveId: string;
  advertiserId: string;
  campaignId: string;
  creativeId: string;
  at: number;
}

export interface ConversionInput {
  advertiserId: string;
  test: boolean;
  keyId: string;
  clickId: string;
  eventId: string;
  eventType: string;
  occurredAt: number;
  receivedAt: number;
  valueMicros: bigint | null;
  currency: string | null;
  windowMs: number;
  skewMs: number;
}

export type ConversionResult =
  | { result: "recorded" | "deduped"; campaignId: string | null }
  | { result: "conflict" | "unknown_click" | "outside_window" };

export interface ConversionRecord {
  eventId: string;
  clickId: string;
  campaignId: string | null;
  creativeId: string | null;
  eventType: string;
  occurredAt: number;
  receivedAt: number;
  valueMicros: bigint | null;
  currency: string | null;
  test: boolean;
}

export interface ConversionQuery {
  since: number;
  until: number;
  includeTest: boolean;
  campaignIds: readonly string[];
  eventTypes: readonly string[];
  limit: number;
  /** Rows strictly after this (occurredAt, eventId), newest first. */
  after: { occurredAt: number; eventId: string } | null;
}

export interface CardDeliveryRow {
  day: string;
  campaignId: string;
  creativeId: string;
  impressions: number;
  clicks: number;
  spentMicros: bigint;
}

export interface ConversionCountRow {
  day: string;
  campaignId: string | null;
  creativeId: string | null;
  conversions: number;
  valueMicros: bigint;
}

/** The editable fields of a paused campaign. */
export interface CampaignPatch {
  name: string;
  cpmMicros: bigint;
  budgetMicros: bigint;
  targetTags: string[];
}

export interface AdvertiserApiStore<C extends CampaignShape = CampaignShape> {
  createKey(key: ApiKeyRecord): Promise<void>;
  /** Every key, revoked ones too, newest first. */
  listKeys(advertiserId: string): Promise<ApiKeyRecord[]>;
  keyByHash(tokenHash: string): Promise<ApiKeyRecord | null>;
  /** False when there was no such live key of this advertiser. */
  revokeKey(advertiserId: string, keyId: string, at: number): Promise<boolean>;
  /** Marks it used, at most once a minute. */
  touchKey(keyId: string, at: number): Promise<void>;
  /** Whether conversions can be reported for this advertiser at all: one unrevoked live key with `ingest`. */
  tracksClicks(advertiserId: string): Promise<boolean>;

  /** The serve's existing click id, or this one. */
  recordClick(click: ClickInput): Promise<string>;
  createTestClick(advertiserId: string, clickId: string, at: number): Promise<void>;
  recordConversion(input: ConversionInput): Promise<ConversionResult>;
  listConversions(advertiserId: string, query: ConversionQuery): Promise<ConversionRecord[]>;
  conversionCounts(advertiserId: string, since: number, until: number): Promise<ConversionCountRow[]>;

  /** `series_for_advertiser` per card, `[since, until)`. */
  deliveryByCard(advertiserId: string, since: number, until: number): Promise<CardDeliveryRow[]>;
  /** Changes a campaign only while it is paused, in one statement; null when it is not (or not theirs). */
  updatePausedCampaign(advertiserId: string, campaignId: string, patch: CampaignPatch): Promise<C | null>;
}

/** What the in-memory store lends this one: its campaigns and receipts, read live. */
export interface MemoryAdvertiserApiPeek<C extends CampaignShape> {
  campaigns(): Map<string, C>;
  receipts(): Iterable<ReceiptShape>;
}

export function createMemoryAdvertiserApiStore<C extends CampaignShape>(peek: MemoryAdvertiserApiPeek<C>): AdvertiserApiStore<C> {
  const keys = new Map<string, ApiKeyRecord>();
  const clicks = new Map<string, { advertiserId: string; serveId: string | null; campaignId: string | null; creativeId: string | null; test: boolean; at: number }>();
  const conversions = new Map<string, ConversionRecord & { advertiserId: string }>();
  const convKey = (advertiserId: string, test: boolean, eventId: string): string => `${advertiserId}\u0000${test}\u0000${eventId}`;

  return {
    async createKey(key) {
      if ([...keys.values()].some((existing) => existing.tokenHash === key.tokenHash)) throw new Error("duplicate key hash");
      keys.set(key.keyId, { ...key, scopes: [...key.scopes] });
    },
    async listKeys(advertiserId) {
      return [...keys.values()].filter((key) => key.advertiserId === advertiserId).sort((a, b) => b.createdAt - a.createdAt).map((key) => ({ ...key, scopes: [...key.scopes] }));
    },
    async keyByHash(tokenHash) {
      const found = [...keys.values()].find((key) => key.tokenHash === tokenHash);
      return found === undefined ? null : { ...found, scopes: [...found.scopes] };
    },
    async revokeKey(advertiserId, keyId, at) {
      const key = keys.get(keyId);
      if (key === undefined || key.advertiserId !== advertiserId || key.revokedAt !== null) return false;
      key.revokedAt = at;
      return true;
    },
    async touchKey(keyId, at) {
      const key = keys.get(keyId);
      if (key !== undefined && (key.lastUsedAt === null || key.lastUsedAt < at - 60_000)) key.lastUsedAt = at;
    },
    async tracksClicks(advertiserId) {
      return [...keys.values()].some((key) => key.advertiserId === advertiserId && key.revokedAt === null && key.mode === "live" && key.scopes.includes("ingest"));
    },
    async recordClick(click) {
      for (const [id, existing] of clicks) if (existing.serveId === click.serveId) return id;
      clicks.set(click.clickId, { advertiserId: click.advertiserId, serveId: click.serveId, campaignId: click.campaignId, creativeId: click.creativeId, test: false, at: click.at });
      return click.clickId;
    },
    async createTestClick(advertiserId, clickId, at) {
      clicks.set(clickId, { advertiserId, serveId: null, campaignId: null, creativeId: null, test: true, at });
    },
    async recordConversion(input) {
      const click = clicks.get(input.clickId);
      if (click === undefined || click.advertiserId !== input.advertiserId || click.test !== input.test) return { result: "unknown_click" };
      if (input.occurredAt < click.at - input.skewMs || input.occurredAt > click.at + input.windowMs || input.occurredAt > input.receivedAt + input.skewMs) {
        return { result: "outside_window" };
      }
      const key = convKey(input.advertiserId, input.test, input.eventId);
      const existing = conversions.get(key);
      if (existing !== undefined) return existing.clickId === input.clickId ? { result: "deduped", campaignId: click.campaignId } : { result: "conflict" };
      conversions.set(key, {
        advertiserId: input.advertiserId, eventId: input.eventId, clickId: input.clickId, campaignId: click.campaignId, creativeId: click.creativeId,
        eventType: input.eventType, occurredAt: input.occurredAt, receivedAt: input.receivedAt, valueMicros: input.valueMicros, currency: input.currency, test: input.test,
      });
      return { result: "recorded", campaignId: click.campaignId };
    },
    async listConversions(advertiserId, query) {
      const rows = [...conversions.values()]
        .filter((row) => row.advertiserId === advertiserId && (query.includeTest || !row.test))
        .filter((row) => row.occurredAt >= query.since && row.occurredAt < query.until)
        .filter((row) => query.campaignIds.length === 0 || (row.campaignId !== null && query.campaignIds.includes(row.campaignId)))
        .filter((row) => query.eventTypes.length === 0 || query.eventTypes.includes(row.eventType))
        .sort((a, b) => b.occurredAt - a.occurredAt || (a.eventId < b.eventId ? 1 : a.eventId > b.eventId ? -1 : 0))
        .filter((row) => query.after === null || row.occurredAt < query.after.occurredAt || (row.occurredAt === query.after.occurredAt && row.eventId < query.after.eventId));
      return rows.slice(0, query.limit).map(({ advertiserId: _owner, ...row }) => ({ ...row }));
    },
    async conversionCounts(advertiserId, since, until) {
      const buckets = new Map<string, ConversionCountRow>();
      for (const row of conversions.values()) {
        if (row.advertiserId !== advertiserId || row.test || row.occurredAt < since || row.occurredAt >= until) continue;
        const day = utcDay(row.occurredAt);
        const key = `${day}\u0000${row.campaignId}\u0000${row.creativeId}`;
        const bucket = buckets.get(key) ?? { day, campaignId: row.campaignId, creativeId: row.creativeId, conversions: 0, valueMicros: 0n };
        bucket.conversions += 1;
        bucket.valueMicros += row.valueMicros ?? 0n;
        buckets.set(key, bucket);
      }
      return [...buckets.values()];
    },
    async deliveryByCard(advertiserId, since, until) {
      const mine = new Set([...peek.campaigns().values()].filter((c) => c.advertiserId === advertiserId).map((c) => c.campaignId));
      const buckets = new Map<string, CardDeliveryRow>();
      for (const r of peek.receipts()) {
        if (!mine.has(r.campaignId) || r.createdAt < since || r.createdAt >= until || r.costMicros === 0n) continue;
        const day = utcDay(r.createdAt);
        const key = `${day}\u0000${r.campaignId}\u0000${r.creativeId}`;
        const row = buckets.get(key) ?? { day, campaignId: r.campaignId, creativeId: r.creativeId, impressions: 0, clicks: 0, spentMicros: 0n };
        if (r.outcome === "click") row.clicks += 1;
        else row.impressions += 1;
        row.spentMicros += r.costMicros;
        buckets.set(key, row);
      }
      return [...buckets.values()].sort((a, b) => (a.day + a.campaignId + a.creativeId < b.day + b.campaignId + b.creativeId ? -1 : 1));
    },
    async updatePausedCampaign(advertiserId, campaignId, patch) {
      const campaign = peek.campaigns().get(campaignId);
      if (campaign === undefined || campaign.advertiserId !== advertiserId || campaign.status !== "paused") return null;
      const next: C = { ...campaign, name: patch.name, cpmMicros: patch.cpmMicros, budgetMicros: patch.budgetMicros, targetTags: [...patch.targetTags] };
      peek.campaigns().set(campaignId, next);
      return { ...next, targetTags: [...next.targetTags] };
    },
  };
}
