import type { SupabaseClient } from "@supabase/supabase-js";
import type { CardProofStore, TrafficSignalStore, TrafficSummary } from "../src/adTraffic.ts";

/**
 * Card proofs and traffic signals in Postgres (migration 20261206120000, services/api/src/adTraffic.ts).
 * Every call throws on a database error; the callers fail open.
 */
export function createCardProofStore(lazy: () => Promise<SupabaseClient>): CardProofStore {
  return {
    async witness({ network, uuids, networkHash, at }) {
      const { error } = await (await lazy()).rpc("record_card_proofs", { p_network: network, p_uuids: uuids.slice(0, 20), p_hash: networkHash, p_at: at });
      if (error) throw new Error(`record_card_proofs failed: ${error.message}`);
    },
    async proof(network, uuid) {
      const { data, error } = await (await lazy()).from("ad_card_proofs").select("network_hash,seen_at").eq("network", network).eq("uuid", uuid).maybeSingle<{ network_hash: string; seen_at: number | string }>();
      if (error) throw new Error(`ad_card_proofs read failed: ${error.message}`);
      return data === null ? null : { networkHash: data.network_hash, at: Number(data.seen_at) };
    },
  };
}

export function createTrafficSignalStore(lazy: () => Promise<SupabaseClient>): TrafficSignalStore {
  return {
    async note(rows, checked, at) {
      const { error } = await (await lazy()).rpc("note_ad_traffic", { p_rows: rows, p_checked: checked, p_at: at });
      if (error) throw new Error(`note_ad_traffic failed: ${error.message}`);
    },
    async summary(now) {
      const { data, error } = await (await lazy()).rpc("ad_traffic_summary", { p_now: now });
      if (error) throw new Error(`ad_traffic_summary failed: ${error.message}`);
      const raw = (data ?? {}) as Record<string, unknown>;
      const count = (value: unknown): number => Number(value ?? 0) || 0;
      const bySignal: Record<string, { last1d: number; last7d: number; enforced7d: number }> = {};
      if (typeof raw["bySignal"] === "object" && raw["bySignal"] !== null) {
        for (const [signal, value] of Object.entries(raw["bySignal"] as Record<string, Record<string, unknown> | null>)) {
          if (value !== null && typeof value === "object") bySignal[signal] = { last1d: count(value["last1d"]), last7d: count(value["last7d"]), enforced7d: count(value["enforced7d"]) };
        }
      }
      const topAccounts = Array.isArray(raw["topAccounts"])
        ? (raw["topAccounts"] as Array<Record<string, unknown>>).filter((row) => typeof row["uid"] === "string").map((row) => ({
          uid: row["uid"] as string,
          signals: count(row["signals"]),
          last: count(row["last"]),
          kinds: Array.isArray(row["kinds"]) ? (row["kinds"] as unknown[]).filter((kind): kind is string => typeof kind === "string") : [],
        }))
        : [];
      const summary: TrafficSummary = { bySignal, topAccounts, checked1d: count(raw["checked1d"]), countedAt: count(raw["countedAt"]) || now };
      return summary;
    },
  };
}
