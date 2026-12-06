import type { SupabaseClient } from "@supabase/supabase-js";
import { ADVERTISER_EVENT_KINDS, isStopReason, type AdvertiserBehaviourStore, type AdvertiserEventKind, type BehaviourRows } from "../src/advertiserBehaviour.ts";

/**
 * Advertisers' changes and funnel rows in Postgres (migration 20261206150000,
 * services/api/src/advertiserBehaviour.ts). Every call throws on a database error: recording is
 * wrapped by its caller, and the admin route answers "not ready" until the migration has run.
 */
export function createAdvertiserBehaviourStore(lazy: () => Promise<SupabaseClient>): AdvertiserBehaviourStore {
  return {
    async record(event) {
      const { error } = await (await lazy()).from("advertiser_events").insert({
        advertiser_id: event.advertiserId,
        campaign_id: event.campaignId,
        kind: event.kind,
        reason: event.reason,
        amount_micros: event.amountMicros === null ? null : event.amountMicros.toString(),
        at: event.at,
      });
      if (error) throw new Error(`advertiser_events insert failed: ${error.message}`);
    },
    async rows(since) {
      const { data, error } = await (await lazy()).rpc("advertiser_behaviour_rows", { p_since: since });
      if (error) throw new Error(`advertiser_behaviour_rows failed: ${error.message}`);
      return parseBehaviourRows(data);
    },
  };
}

type Raw = Record<string, unknown>;
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.filter((row): row is Raw => row !== null && typeof row === "object") : []);
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number => Number(value ?? 0) || 0;
const big = (value: unknown): bigint => {
  try { return BigInt(typeof value === "string" || typeof value === "number" ? value : 0); } catch { return 0n; }
};

export function parseBehaviourRows(data: unknown): BehaviourRows {
  const raw = (data ?? {}) as Raw;
  return {
    advertisers: list(raw["advertisers"]).map((row) => ({ advertiserId: text(row["advertiserId"]), createdAt: num(row["createdAt"]), suspended: row["suspended"] === true })),
    campaigns: list(raw["campaigns"]).map((row) => ({
      advertiserId: text(row["advertiserId"]),
      createdAt: num(row["createdAt"]),
      status: row["status"] === "active" || row["status"] === "ended" ? row["status"] : "paused",
      cpmMicros: big(row["cpmMicros"]),
      budgetMicros: big(row["budgetMicros"]),
      tags: num(row["tags"]),
      spentMicros: big(row["spentMicros"]),
    })),
    creatives: list(raw["creatives"]).map((row) => ({ advertiserId: text(row["advertiserId"]), status: row["status"] === "approved" || row["status"] === "rejected" ? row["status"] : "pending" })),
    orders: list(raw["orders"]).map((row) => ({ advertiserId: text(row["advertiserId"]), createdAt: num(row["createdAt"]), status: text(row["status"]), amountMicros: big(row["amountMicros"]) })),
    events: list(raw["events"]).flatMap((row) => {
      const kind = row["kind"];
      if (!(ADVERTISER_EVENT_KINDS as readonly unknown[]).includes(kind)) return [];
      return [{
        advertiserId: text(row["advertiserId"]),
        campaignId: text(row["campaignId"]),
        kind: kind as AdvertiserEventKind,
        reason: isStopReason(row["reason"]) ? row["reason"] : null,
        amountMicros: row["amountMicros"] === null || row["amountMicros"] === undefined ? null : big(row["amountMicros"]),
        at: num(row["at"]),
      }];
    }),
  };
}
