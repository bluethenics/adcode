import type { SupabaseClient } from "@supabase/supabase-js";
import { DEFAULT_SITE_HOME, HERO_LEADS, type HeroLead, type SiteHomeStore } from "../src/siteHome.ts";

/**
 * The home page's lead button: the one-row `site_home_settings` of migration 20261206170000.
 * A database a migration behind reads as the live page ('browser'); saving needs the table.
 */
type Row = { hero_lead: string; updated_at: number | string | null; updated_by: string | null };

export function createSiteHomeStore(lazy: () => Promise<SupabaseClient>): SiteHomeStore {
  return {
    async get() {
      const { data, error } = await (await lazy()).from("site_home_settings").select("hero_lead,updated_at,updated_by").eq("id", 1).maybeSingle<Row>();
      if (error !== null || data === null || !(HERO_LEADS as readonly string[]).includes(data.hero_lead)) return DEFAULT_SITE_HOME;
      return { heroLead: data.hero_lead as HeroLead, updatedAt: data.updated_at === null ? null : Number(data.updated_at), updatedBy: data.updated_by };
    },
    async put(next, adminUid, now) {
      const db = await lazy();
      const { error } = await db.from("site_home_settings").upsert({ id: 1, hero_lead: next.heroLead, updated_at: now, updated_by: adminUid });
      if (error !== null) throw new Error(`Site home (save): ${error.message}`);
      const audit = await db.from("audit_log").insert({ admin_uid: adminUid, action: `site-home:hero-lead:${next.heroLead}`, subject_uid: "*", at: now });
      if (audit.error !== null) throw new Error(`Site home (audit): ${audit.error.message}`);
    },
  };
}
