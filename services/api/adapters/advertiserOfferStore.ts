import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_ADVERTISER_OFFER, type AdvertiserOfferStore } from "../src/advertiserOffer.ts";

/**
 * The first-deposit match settings in Postgres: the one-row `advertiser_offer_settings` of
 * migration 20261202120000. The webhook's SQL reads the same row inside its transaction;
 * this is what the site and the admin panel read.
 *
 * A database a migration behind - no table, no row - reads as the offer being off, so the
 * site shows no promise the webhook cannot keep. Saving needs the table, and says so.
 */
type Row = { enabled: boolean; minimum_micros: number | string; bonus_micros: number | string; ends_at: number | string | null; updated_at: number | string | null; updated_by: string | null };

export function createAdvertiserOfferStore(lazy: () => Promise<SupabaseClient>): AdvertiserOfferStore {
  return {
    async get() {
      const { data, error } = await (await lazy()).from("advertiser_offer_settings")
        .select("enabled,minimum_micros::text,bonus_micros::text,ends_at,updated_at,updated_by").eq("id", 1).maybeSingle<Row>();
      if (error !== null || data === null) return DEFAULT_ADVERTISER_OFFER;
      return {
        enabled: data.enabled === true,
        minimumMicros: BigInt(String(data.minimum_micros)),
        bonusMicros: BigInt(String(data.bonus_micros)),
        endsAt: data.ends_at === null ? null : Number(data.ends_at),
        updatedAt: data.updated_at === null ? null : Number(data.updated_at),
        updatedBy: data.updated_by,
      };
    },
    async put(next, adminUid, now) {
      const db = await lazy();
      const { error } = await db.from("advertiser_offer_settings").upsert({
        id: 1,
        enabled: next.enabled,
        minimum_micros: next.minimumMicros.toString(),
        bonus_micros: next.bonusMicros.toString(),
        ends_at: next.endsAt,
        updated_at: now,
        updated_by: adminUid,
      });
      if (error !== null) throw new Error(`Advertiser offer (save): ${error.message}`);
      const audit = await db.from("audit_log").insert({
        admin_uid: adminUid,
        action: `advertiser-offer:${next.enabled ? "on" : "off"}:${next.minimumMicros / 1_000_000n}:${next.bonusMicros / 1_000_000n}`,
        subject_uid: "*",
        at: now,
      });
      if (audit.error !== null) throw new Error(`Advertiser offer (audit): ${audit.error.message}`);
    },
  };
}
