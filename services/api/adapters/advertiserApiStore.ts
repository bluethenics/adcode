import type { SupabaseClient } from "@supabase/supabase-js";
import { API_SCOPES, isApiScope, type AdvertiserApiStore, type ApiKeyRecord, type ConversionResult } from "../src/advertiserApiStore.ts";
import type { CampaignRecord } from "../src/store.ts";
import { CAMPAIGN_COLS, toCampaign, type CampaignRow } from "./supabaseRows.ts";

/**
 * The advertiser API in Postgres (migration 20261206190000, services/api/src/advertiserApiStore.ts).
 * Every call throws on a database error; the routes answer 500 and the serve and click paths fail
 * open to the card's own link.
 */
const KEY_COLS = "key_id,advertiser_id,owner_uid,name,display_prefix,token_hash,scopes,mode,created_at,last_used_at,revoked_at";

interface KeyRow {
  key_id: string;
  advertiser_id: string;
  owner_uid: string;
  name: string;
  display_prefix: string;
  token_hash: string;
  scopes: string[];
  mode: string;
  created_at: number | string;
  last_used_at: number | string | null;
  revoked_at: number | string | null;
}

const num = (value: number | string | null): number | null => (value === null ? null : Number(value));

function toKey(row: KeyRow): ApiKeyRecord {
  return {
    keyId: row.key_id,
    advertiserId: row.advertiser_id,
    ownerUid: row.owner_uid,
    name: row.name,
    displayPrefix: row.display_prefix,
    tokenHash: row.token_hash,
    scopes: API_SCOPES.filter((scope) => (row.scopes ?? []).filter(isApiScope).includes(scope)),
    mode: row.mode === "test" ? "test" : "live",
    createdAt: Number(row.created_at),
    lastUsedAt: num(row.last_used_at),
    revokedAt: num(row.revoked_at),
  };
}

const fail = (what: string, error: { message: string }): never => { throw new Error(`advertiser API ${what} failed: ${error.message}`); };

export function createAdvertiserApiStore(lazy: () => Promise<SupabaseClient>): AdvertiserApiStore<CampaignRecord> {
  return {
    async createKey(key) {
      const { error } = await (await lazy()).from("advertiser_api_keys").insert({
        key_id: key.keyId, advertiser_id: key.advertiserId, owner_uid: key.ownerUid, name: key.name, display_prefix: key.displayPrefix,
        token_hash: key.tokenHash, scopes: key.scopes, mode: key.mode, created_at: key.createdAt, last_used_at: null, revoked_at: null,
      });
      if (error) fail("createKey", error);
    },
    async listKeys(advertiserId) {
      const { data, error } = await (await lazy()).from("advertiser_api_keys").select(KEY_COLS).eq("advertiser_id", advertiserId).order("created_at", { ascending: false }).limit(200);
      if (error) fail("listKeys", error);
      return ((data ?? []) as KeyRow[]).map(toKey);
    },
    async keyByHash(tokenHash) {
      const { data, error } = await (await lazy()).from("advertiser_api_keys").select(KEY_COLS).eq("token_hash", tokenHash).maybeSingle();
      if (error) fail("keyByHash", error);
      return data === null ? null : toKey(data as KeyRow);
    },
    async revokeKey(advertiserId, keyId, at) {
      const { data, error } = await (await lazy()).from("advertiser_api_keys").update({ revoked_at: at })
        .eq("key_id", keyId).eq("advertiser_id", advertiserId).is("revoked_at", null).select("key_id");
      if (error) fail("revokeKey", error);
      return (data ?? []).length === 1;
    },
    async touchKey(keyId, at) {
      const { error } = await (await lazy()).rpc("touch_advertiser_api_key", { p_key_id: keyId, p_now: at });
      if (error) fail("touchKey", error);
    },
    async tracksClicks(advertiserId) {
      const { data, error } = await (await lazy()).from("advertiser_api_keys").select("key_id")
        .eq("advertiser_id", advertiserId).eq("mode", "live").is("revoked_at", null).contains("scopes", ["ingest"]).limit(1);
      if (error) fail("tracksClicks", error);
      return (data ?? []).length > 0;
    },
    async recordClick(click) {
      const { data, error } = await (await lazy()).rpc("record_advertiser_click", {
        p_click_id: click.clickId, p_serve_id: click.serveId, p_advertiser_id: click.advertiserId,
        p_campaign_id: click.campaignId, p_creative_id: click.creativeId, p_at: click.at,
      });
      if (error) fail("recordClick", error);
      if (typeof data !== "string") throw new Error("advertiser API recordClick returned no id");
      return data;
    },
    async createTestClick(advertiserId, clickId, at) {
      const { error } = await (await lazy()).from("advertiser_clicks").insert({ click_id: clickId, serve_id: null, advertiser_id: advertiserId, campaign_id: null, creative_id: null, test: true, clicked_at: at });
      if (error) fail("createTestClick", error);
    },
    async recordConversion(input) {
      const { data, error } = await (await lazy()).rpc("record_advertiser_conversion", {
        p_advertiser_id: input.advertiserId, p_test: input.test, p_key_id: input.keyId, p_click_id: input.clickId,
        p_event_id: input.eventId, p_event_type: input.eventType, p_occurred_at: input.occurredAt, p_received_at: input.receivedAt,
        p_value_micros: input.valueMicros === null ? null : input.valueMicros.toString(), p_currency: input.currency,
        p_window_ms: input.windowMs, p_skew_ms: input.skewMs,
      });
      if (error) fail("recordConversion", error);
      const row = (Array.isArray(data) ? data[0] : data) as { result?: string; campaign_id?: string | null } | undefined;
      const result = row?.result;
      if (result === "recorded" || result === "deduped") return { result, campaignId: row?.campaign_id ?? null } satisfies ConversionResult;
      if (result === "conflict" || result === "unknown_click" || result === "outside_window") return { result };
      throw new Error("advertiser API recordConversion returned no result");
    },
    async listConversions(advertiserId, query) {
      let request = (await lazy()).from("advertiser_conversions")
        .select("event_id,click_id,campaign_id,creative_id,event_type,occurred_at,received_at,value_micros,currency,test")
        .eq("advertiser_id", advertiserId)
        .gte("occurred_at", query.since)
        .lt("occurred_at", query.until);
      if (!query.includeTest) request = request.eq("test", false);
      if (query.campaignIds.length > 0) request = request.in("campaign_id", [...query.campaignIds]);
      if (query.eventTypes.length > 0) request = request.in("event_type", [...query.eventTypes]);
      // Keyset pagination, newest first. The event id is quoted for PostgREST's filter grammar.
      if (query.after !== null) {
        const id = `"${query.after.eventId.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
        request = request.or(`occurred_at.lt.${query.after.occurredAt},and(occurred_at.eq.${query.after.occurredAt},event_id.lt.${id})`);
      }
      const { data, error } = await request.order("occurred_at", { ascending: false }).order("event_id", { ascending: false }).limit(query.limit);
      if (error) fail("listConversions", error);
      return ((data ?? []) as Array<{ event_id: string; click_id: string; campaign_id: string | null; creative_id: string | null; event_type: string; occurred_at: number | string; received_at: number | string; value_micros: number | string | null; currency: string | null; test: boolean }>).map((row) => ({
        eventId: row.event_id, clickId: row.click_id, campaignId: row.campaign_id, creativeId: row.creative_id, eventType: row.event_type,
        occurredAt: Number(row.occurred_at), receivedAt: Number(row.received_at),
        valueMicros: row.value_micros === null ? null : BigInt(row.value_micros), currency: row.currency, test: row.test,
      }));
    },
    async conversionCounts(advertiserId, since, until) {
      const { data, error } = await (await lazy()).rpc("advertiser_conversion_counts", { p_advertiser_id: advertiserId, p_since: since, p_until: until });
      if (error) fail("conversionCounts", error);
      return ((data ?? []) as Array<{ day: string; campaign_id: string | null; creative_id: string | null; conversions: number | string; value_micros: string | null }>).map((row) => ({
        day: row.day, campaignId: row.campaign_id, creativeId: row.creative_id, conversions: Number(row.conversions), valueMicros: BigInt(row.value_micros ?? "0"),
      }));
    },
    async deliveryByCard(advertiserId, since, until) {
      const { data, error } = await (await lazy()).rpc("advertiser_delivery_by_card", { p_advertiser_id: advertiserId, p_since: since, p_until: until });
      if (error) fail("deliveryByCard", error);
      return ((data ?? []) as Array<{ day: string; campaign_id: string; creative_id: string; impressions: number | string; clicks: number | string; spent_micros: string }>).map((row) => ({
        day: row.day, campaignId: row.campaign_id, creativeId: row.creative_id, impressions: Number(row.impressions), clicks: Number(row.clicks), spentMicros: BigInt(row.spent_micros),
      }));
    },
    async updatePausedCampaign(advertiserId, campaignId, patch) {
      // One UPDATE guarded on status: a resume racing this either lands first (nothing changes here)
      // or after (it reserves the new budget). A reservation is never left behind on an edited row.
      const { data, error } = await (await lazy()).from("campaigns").update({
        name: patch.name, cpm_micros: patch.cpmMicros.toString(), budget_micros: patch.budgetMicros.toString(), target_tags: patch.targetTags,
      }).eq("campaign_id", campaignId).eq("advertiser_id", advertiserId).eq("status", "paused").select(CAMPAIGN_COLS);
      if (error) fail("updatePausedCampaign", error);
      const row = (data ?? [])[0] as CampaignRow | undefined;
      return row === undefined ? null : toCampaign(row);
    },
  };
}
