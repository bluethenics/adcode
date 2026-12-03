import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isLifecycleKind,
  type LifecycleAdminStore, type LifecycleJob, type LifecycleKindStats, type LifecycleOffer, type LifecycleStore,
} from "../src/lifecycleEmails.ts";

/** Lifecycle email storage: every rule, lease and switch lives in SQL (20261202150000_lifecycle_emails.sql). */
export function createSupabaseLifecycleStore(): LifecycleStore & LifecycleAdminStore {
  let client: SupabaseClient | undefined;
  async function rpc(name: string, args: Record<string, unknown>) {
    if (!client) {
      const url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
      if (!url || !key) throw new Error("Lifecycle email storage unavailable");
      const { createClient } = await import("@supabase/supabase-js");
      client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    }
    const { data, error } = await client.rpc(name, args);
    if (error) throw new Error("Lifecycle email operation failed: " + name);
    return data;
  }
  const offerFrom = (raw: unknown): LifecycleOffer | null => {
    if (typeof raw !== "object" || raw === null) return null;
    const value = raw as Record<string, unknown>;
    return {
      live: value["live"] === true,
      minimumMicros: Number(value["minimumMicros"] ?? 0),
      bonusMicros: Number(value["bonusMicros"] ?? 0),
      endsAt: value["endsAt"] == null ? null : Number(value["endsAt"]),
    };
  };
  return {
    async prepare(now) { await rpc("email_lifecycle_prepare", { p_now: now, p_seed: false }); },
    async claim(now, limit) {
      const rows = await rpc("email_lifecycle_claim", { p_now: now, p_limit: limit }) as {
        id: string; lease_token: string; kind: string; email: string; name: string | null;
        data: Record<string, unknown> | null; unsubscribe_token: string | null; offer: unknown;
      }[] | null;
      const jobs: LifecycleJob[] = [];
      for (const row of rows ?? []) {
        if (!isLifecycleKind(row.kind)) continue; // a kind this build does not know stays leased and expires
        jobs.push({
          id: row.id, leaseToken: row.lease_token, kind: row.kind, email: row.email, name: row.name ?? "",
          data: row.data ?? {}, unsubscribeToken: row.unsubscribe_token, offer: offerFrom(row.offer),
        });
      }
      return jobs;
    },
    async eligible(id, leaseToken, now) {
      return await rpc("email_lifecycle_eligible", { p_id: id, p_lease: leaseToken, p_now: now }) === true;
    },
    async finish(id, leaseToken, result, now) {
      await rpc("email_lifecycle_finish", "providerId" in result
        ? { p_id: id, p_lease: leaseToken, p_provider_id: result.providerId, p_retry: false, p_code: null, p_now: now }
        : { p_id: id, p_lease: leaseToken, p_provider_id: null, p_retry: result.retry, p_code: result.code, p_now: now });
    },
    async list(now) {
      const rows = await rpc("email_lifecycle_stats", { p_now: now }) as {
        kind: string; enabled: boolean; pending: number | string; sent_30d: number | string; delivered_30d: number | string;
        failed_30d: number | string; last_sent_at: number | string | null;
      }[] | null;
      const stats: LifecycleKindStats[] = [];
      for (const row of rows ?? []) {
        if (!isLifecycleKind(row.kind)) continue;
        stats.push({
          kind: row.kind, enabled: row.enabled === true, pending: Number(row.pending), sent30d: Number(row.sent_30d),
          delivered30d: Number(row.delivered_30d), failed30d: Number(row.failed_30d),
          lastSentAt: row.last_sent_at == null ? null : Number(row.last_sent_at),
        });
      }
      return stats;
    },
    async setEnabled(kind, enabled, by, now) {
      await rpc("email_lifecycle_set_kind", { p_kind: kind, p_enabled: enabled, p_by: by, p_now: now });
    },
    async unsubscribe(token, now) { await rpc("email_lifecycle_unsubscribe", { p_token: token, p_now: now }); },
    async backfill(now, send) { return Number(await rpc("email_lifecycle_backfill", { p_now: now, p_send: send })); },
  };
}
