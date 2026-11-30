import type { SupabaseClient } from "@supabase/supabase-js";
import type { NetworkImpressionStore, NetworkImpressionSummary, NetworkShown } from "../src/networkImpressions.ts";
import type { NetworkClickStore, NetworkClicked } from "../src/networkClicks.ts";

/**
 * Partner-card impressions in Postgres: `network_impressions`, one row per card, and the two
 * functions of migration 20261113200000 - an insert that ignores a card already counted, and
 * the totals and 30-day series the admin's growth figures add in. Migration 20261125120000 lets
 * any network's cards in and adds each network's last day and week to the summary.
 */
export function createNetworkImpressionStore(lazy: () => Promise<SupabaseClient>): NetworkImpressionStore {
  return {
    async record(impression, at) {
      const { data, error } = await (await lazy()).rpc("record_network_impression", {
        p_slot_id: impression.slotId,
        p_network: impression.network,
        p_layout: impression.layout,
        p_at: at,
      });
      if (error) throw new Error(`record_network_impression failed: ${error.message}`);
      return data === true;
    },
    async summary(now) {
      const { data, error } = await (await lazy()).rpc("network_impression_summary", { p_now: now });
      if (error) throw new Error(`network_impression_summary failed: ${error.message}`);
      const raw = (data ?? {}) as { total?: unknown; last1d?: unknown; last7d?: unknown; last30d?: unknown; daily?: unknown };
      const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : Number(value ?? 0) || 0);
      const daily: Record<string, number> = {};
      if (Array.isArray(raw.daily)) {
        for (const row of raw.daily as Array<{ day?: unknown; count?: unknown }>) {
          if (typeof row.day === "string") daily[row.day] = count(row.count);
        }
      }
      // Each network's last day and week (migration 20261125120000); absent before it is applied.
      const split = (raw as { byNetwork?: unknown }).byNetwork;
      const byNetwork: Record<string, NetworkShown> = {};
      if (typeof split === "object" && split !== null && !Array.isArray(split)) {
        for (const [network, shown] of Object.entries(split as Record<string, { last1d?: unknown; last7d?: unknown } | null>)) {
          if (shown !== null && typeof shown === "object") byNetwork[network] = { last1d: count(shown.last1d), last7d: count(shown.last7d) };
        }
      }
      const summary: NetworkImpressionSummary = { total: count(raw.total), last1d: count(raw.last1d), last7d: count(raw.last7d), last30d: count(raw.last30d), daily, ...(split === undefined ? {} : { byNetwork }) };
      return summary;
    },
  };
}

/**
 * Clicks per network in Postgres: `network_clicks`, one row per card clicked, and the two
 * functions of migration 20261129121000 (services/api/src/networkClicks.ts).
 */
export function createNetworkClickStore(lazy: () => Promise<SupabaseClient>): NetworkClickStore {
  return {
    async record(click, at) {
      const { data, error } = await (await lazy()).rpc("record_network_click", { p_network: click.network, p_card_id: click.cardId, p_layout: click.layout, p_at: at });
      if (error) throw new Error(`record_network_click failed: ${error.message}`);
      return data === true;
    },
    async summary(now) {
      const { data, error } = await (await lazy()).rpc("network_click_summary", { p_now: now });
      if (error) throw new Error(`network_click_summary failed: ${error.message}`);
      const count = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : Number(value ?? 0) || 0);
      const out: Record<string, NetworkClicked> = {};
      if (typeof data === "object" && data !== null && !Array.isArray(data)) {
        for (const [network, clicked] of Object.entries(data as Record<string, { last1d?: unknown; last7d?: unknown } | null>)) {
          if (clicked !== null && typeof clicked === "object") out[network] = { last1d: count(clicked.last1d), last7d: count(clicked.last7d) };
        }
      }
      return out;
    },
  };
}
