import type { SupabaseClient } from "@supabase/supabase-js";
import type { ProductAnalyticsStore, ProductEvent, ProductInstallStats, ProductUsageRow } from "../src/productAnalytics.ts";

/** ADCode 3.x product analytics in Supabase (migration 20261213120000_product_analytics). */
export function createProductAnalyticsStore(): ProductAnalyticsStore {
  let client: SupabaseClient | undefined;
  async function db(): Promise<SupabaseClient> {
    if (client) return client;
    const url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_SERVICE_ROLE_KEY"];
    if (!url || !key) throw new Error("Product analytics require Supabase configuration");
    const { createClient } = await import("@supabase/supabase-js");
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return client;
  }
  return {
    async record(batch) {
      const { data, error } = await (await db()).rpc("record_product_events", {
        p_batch_key: batch.key,
        p_rows: batch.rows,
        p_installs: batch.installs,
        p_install_providers: batch.installProviders,
      });
      if (error) throw new Error("Product analytics write failed");
      return data === true;
    },
    async readUsage(startDay, endDay) {
      const rows: ProductUsageRow[] = [];
      for (let offset = 0; offset <= 200_000; offset += 1000) {
        const { data, error } = await (await db()).from("product_usage_daily")
          .select("day,event,provider,model,detail,surface,count,failures,input_tokens,cached_input_tokens,output_tokens,reasoning_tokens,duration_ms")
          .gte("day", startDay).lt("day", endDay).order("day").order("event").order("provider").order("model").order("detail").order("surface")
          .range(offset, offset + 999);
        if (error) throw new Error("Product analytics read failed");
        for (const row of (data ?? []) as Record<string, string | number>[]) {
          rows.push({
            day: String(row["day"]),
            event: String(row["event"]) as ProductEvent,
            provider: String(row["provider"]),
            model: String(row["model"]),
            detail: String(row["detail"]),
            surface: String(row["surface"]),
            count: Number(row["count"]),
            failures: Number(row["failures"]),
            inputTokens: Number(row["input_tokens"]),
            cachedInputTokens: Number(row["cached_input_tokens"]),
            outputTokens: Number(row["output_tokens"]),
            reasoningTokens: Number(row["reasoning_tokens"]),
            durationMs: Number(row["duration_ms"]),
          });
        }
        if ((data ?? []).length < 1000) break;
      }
      return rows;
    },
    async readInstalls(startDay, endDay) {
      const { data, error } = await (await db()).rpc("product_install_stats", { p_start: startDay, p_end: endDay });
      if (error || typeof data !== "object" || data === null) throw new Error("Product install read failed");
      const value = data as Partial<ProductInstallStats>;
      return {
        unique: Number(value.unique ?? 0),
        daily: (value.daily ?? []).map((row) => ({ day: String(row.day), installs: Number(row.installs) })),
        byPlatform: (value.byPlatform ?? []).map((row) => ({ name: String(row.name), installs: Number(row.installs) })),
        byVersion: (value.byVersion ?? []).map((row) => ({ name: String(row.name), installs: Number(row.installs) })),
        byProvider: (value.byProvider ?? []).map((row) => ({ name: String(row.name), installs: Number(row.installs) })),
      };
    },
  };
}
