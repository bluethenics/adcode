import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AdHealthSnapshot,
  AdHealthStore,
  AdIntegrityAlertView,
  AdNetworkBreakerView,
  AdNetworkConfiguredView,
  AdNetworkEventCount,
  AdvertiserApiKeyHealth,
  AdvertiserRecentEvent,
  RawCampaignHealth,
} from "../src/adHealth.ts";

/**
 * Real-time advertising delivery and Advertiser API health reader (migration 20261210150000).
 * Calls `admin_ad_health_snapshot` in one Postgres RPC so every window count is exact.
 */
export function createAdHealthStore(lazy: () => Promise<SupabaseClient>): AdHealthStore {
  return {
    async snapshot(since: number, now: number, bucketMs: number): Promise<AdHealthSnapshot> {
      const { data, error } = await (await lazy()).rpc("admin_ad_health_snapshot", {
        p_since: since,
        p_now: now,
        p_bucket_ms: bucketMs,
      });
      if (error) throw new Error(`admin_ad_health_snapshot failed: ${error.message}`);
      return parseAdHealthSnapshot(data);
    },
  };
}

type Raw = Record<string, unknown>;
const obj = (value: unknown): Raw => (value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : {});
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter((row): row is Raw => row !== null && typeof row === "object") : []);
const text = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback);
const optText = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);
const num = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const optNum = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};
const textList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

export function parseAdHealthSnapshot(data: unknown): AdHealthSnapshot {
  const root = obj(data);
  const cfg = obj(root["config"]);
  const totals = obj(root["windowTotals"]);
  const api = obj(root["advertiserApi"]);
  const nets = obj(root["networks"]);

  return {
    config: {
      killSwitch: cfg["killSwitch"] === true,
      minIntervalMs: num(cfg["minIntervalMs"]),
      dailyCap: num(cfg["dailyCap"]),
      defaultCpmMicros: text(cfg["defaultCpmMicros"], "2000000"),
      floorCpmMicros: text(cfg["floorCpmMicros"], "2000000"),
      revSharePercent: num(cfg["revSharePercent"]),
      serveTtlMs: num(cfg["serveTtlMs"]),
      rateWindowMs: num(cfg["rateWindowMs"]),
      requestsPerWindow: num(cfg["requestsPerWindow"]),
    },
    windowTotals: {
      serves: num(totals["serves"]),
      testServes: num(totals["testServes"]),
      uniqueUsers: num(totals["uniqueUsers"]),
      expiredServes: num(totals["expiredServes"]),
      impressions: num(totals["impressions"]),
      clicks: num(totals["clicks"]),
      unbilledReceipts: num(totals["unbilledReceipts"]),
      spentMicros: text(totals["spentMicros"], "0"),
    },
    timeline: list(root["timeline"]).map((row) => ({
      at: num(row["at"]),
      serves: num(row["serves"]),
      impressions: num(row["impressions"]),
      clicks: num(row["clicks"]),
    })),
    campaigns: list(root["campaigns"]).map((row): RawCampaignHealth => ({
      campaignId: text(row["campaignId"]),
      advertiserId: text(row["advertiserId"]),
      advertiserName: text(row["advertiserName"]),
      advertiserSuspended: row["advertiserSuspended"] === true,
      name: text(row["name"]),
      status: row["status"] === "active" || row["status"] === "ended" ? row["status"] : "paused",
      createdAt: num(row["createdAt"]),
      cpmMicros: text(row["cpmMicros"], "2000000"),
      budgetMicros: text(row["budgetMicros"], "0"),
      spentMicros: text(row["spentMicros"], "0"),
      targetTags: textList(row["targetTags"]),
      approvedCreatives: num(row["approvedCreatives"]),
      pendingCreatives: num(row["pendingCreatives"]),
      rejectedCreatives: num(row["rejectedCreatives"]),
      offOriginLogos: num(row["offOriginLogos"]),
      windowServes: num(row["windowServes"]),
      windowUniqueUsers: num(row["windowUniqueUsers"]),
      windowImpressions: num(row["windowImpressions"]),
      windowClicks: num(row["windowClicks"]),
      windowUnbilledReceipts: num(row["windowUnbilledReceipts"]),
      windowSpentMicros: text(row["windowSpentMicros"], "0"),
      lifetimeServes: num(row["lifetimeServes"]),
      lifetimeImpressions: num(row["lifetimeImpressions"]),
      lifetimeClicks: num(row["lifetimeClicks"]),
      lastServedAt: optNum(row["lastServedAt"]),
      lastImpressionAt: optNum(row["lastImpressionAt"]),
    })),
    advertiserApi: {
      liveKeys: num(api["liveKeys"]),
      testKeys: num(api["testKeys"]),
      revokedKeys: num(api["revokedKeys"]),
      keysUsedInWindow: num(api["keysUsedInWindow"]),
      clicksInWindow: num(api["clicksInWindow"]),
      conversionsInWindow: num(api["conversionsInWindow"]),
      testConversionsInWindow: num(api["testConversionsInWindow"]),
      lastConversionAt: optNum(api["lastConversionAt"]),
      keys: list(api["keys"]).map((row): AdvertiserApiKeyHealth => ({
        keyId: text(row["keyId"]),
        advertiserId: text(row["advertiserId"]),
        advertiserName: text(row["advertiserName"]),
        name: text(row["name"]),
        displayPrefix: text(row["displayPrefix"]),
        mode: row["mode"] === "test" ? "test" : "live",
        scopes: textList(row["scopes"]),
        createdAt: num(row["createdAt"]),
        lastUsedAt: optNum(row["lastUsedAt"]),
      })),
      recentEvents: list(api["recentEvents"]).map((row): AdvertiserRecentEvent => ({
        advertiserId: text(row["advertiserId"]),
        advertiserName: text(row["advertiserName"]),
        campaignId: text(row["campaignId"]),
        campaignName: text(row["campaignName"]),
        kind: text(row["kind"]),
        reason: optText(row["reason"]),
        amountMicros: optText(row["amountMicros"]),
        at: num(row["at"]),
      })),
    },
    networks: {
      breakers: list(nets["breakers"]).map((row): AdNetworkBreakerView => ({
        network: text(row["network"]),
        open: row["open"] === true,
        reason: optText(row["reason"]),
        openedAt: optNum(row["openedAt"]),
        closedAt: optNum(row["closedAt"]),
      })),
      integrityAlerts: list(nets["integrityAlerts"]).map((row): AdIntegrityAlertView => ({
        network: text(row["network"]),
        reason: text(row["reason"]),
        details: optText(row["details"]),
        at: num(row["at"]),
      })),
      eventsInWindow: list(nets["eventsInWindow"]).map((row): AdNetworkEventCount => ({
        networkId: text(row["networkId"]),
        event: text(row["event"]),
        count: num(row["count"]),
      })),
      configured: list(nets["configured"]).map((row): AdNetworkConfiguredView => ({
        id: text(row["id"]),
        name: text(row["name"]),
        provider: text(row["provider"], "unknown"),
        enabled: row["enabled"] === true,
        updatedAt: optNum(row["updatedAt"]),
      })),
    },
  };
}
