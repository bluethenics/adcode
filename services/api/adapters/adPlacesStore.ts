import type { SupabaseClient } from "@supabase/supabase-js";
import { AD_PLACES, isAdPlace, type AdPlaceFigures, type AdPlaceViewStore } from "../src/adPlaces.ts";

/**
 * Where placed cards were shown, in Postgres (migration 20261206180000, services/api/src/adPlaces.ts).
 * Every call throws on a database error; the callers fail open.
 */
export function createAdPlaceViewStore(lazy: () => Promise<SupabaseClient>): AdPlaceViewStore {
  return {
    async record(rows) {
      const { error } = await (await lazy()).from("ad_place_views").upsert(
        rows.map((row) => ({ uid: row.uid, receipt_id: row.receiptId, placement: row.placement, outcome: row.outcome, at: row.at })),
        { onConflict: "uid,receipt_id", ignoreDuplicates: true },
      );
      if (error) throw new Error(`ad_place_views write failed: ${error.message}`);
    },
    async summary(now) {
      const { data, error } = await (await lazy()).rpc("ad_place_summary", { p_now: now });
      if (error) throw new Error(`ad_place_summary failed: ${error.message}`);
      const raw = (Array.isArray(data) ? data : []) as Array<Record<string, unknown>>;
      const count = (value: unknown): number => Number(value ?? 0) || 0;
      const byPlace = new Map(raw.filter((row) => isAdPlace(row["placement"])).map((row) => [row["placement"] as string, row]));
      const places = AD_PLACES.map((placement): AdPlaceFigures => {
        const row = byPlace.get(placement);
        return { placement, views1d: count(row?.["views1d"]), views7d: count(row?.["views7d"]), clicks7d: count(row?.["clicks7d"]), accounts7d: count(row?.["accounts7d"]) };
      });
      return { places, countedAt: now };
    },
  };
}
