import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountDeletionStore } from "../src/accountDeletionTypes.ts";

/**
 * Account deletion in Postgres: `delete_account` (migration 20261129120000) does the whole erase
 * in one transaction; this only calls it and reads which subscriptions still renew.
 */
export function createAccountDeletionStore(lazy: () => Promise<SupabaseClient>): AccountDeletionStore {
  return {
    async renewingSubscriptions(uid, now) {
      const { data, error } = await (await lazy()).from("ai_subscriptions")
        .select("provider_subscription_id,status,ends_at,cancel_at_period_end")
        .eq("uid", uid).eq("cancel_at_period_end", false).gt("ends_at", now);
      if (error !== null) throw new Error(`Account deletion (subscriptions): ${error.message}`);
      return ((data ?? []) as { provider_subscription_id: string; status: string }[])
        .filter((row) => !["cancelled", "expired", "failed"].includes(row.status))
        .map((row) => row.provider_subscription_id);
    },
    async erase(uid, now) {
      const { data, error } = await (await lazy()).rpc("delete_account", { p_uid: uid, p_now: now });
      if (error !== null) throw new Error(`Account deletion (erase): ${error.message}`);
      const counts: Record<string, number> = {};
      for (const [key, value] of Object.entries((data ?? {}) as Record<string, unknown>)) counts[key] = Number(value);
      return counts;
    },
  };
}
