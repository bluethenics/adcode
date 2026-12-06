/**
 * The home page's lead button, chosen in Admin > Analytics > Conversion.
 *
 * The home page offers two ways in - "Open ADCode in browser" and "Get the desktop app" - and
 * the first, filled one is the one most people press. Which leads is a cheap, reversible test
 * that needs no redesign: the same two buttons swap places and styles. 'browser' is the live
 * page and the answer whenever the setting cannot be read.
 *
 * Each press is recorded with its button's placement and the lead it was shown under (`hero`,
 * `hero-desktop-first`), so the conversion report can compare the two.
 *
 *   GET /v1/site-home         public, cached a minute: what the home page renders
 *   GET /v1/admin/site-home   the setting with who changed it and when
 *   PUT /v1/admin/site-home   { heroLead: "browser" | "desktop" }
 */
export const HERO_LEADS = ["browser", "desktop"] as const;
export type HeroLead = (typeof HERO_LEADS)[number];

export interface SiteHome {
  readonly heroLead: HeroLead;
  readonly updatedAt: number | null;
  readonly updatedBy: string | null;
}

export const DEFAULT_SITE_HOME: SiteHome = { heroLead: "browser", updatedAt: null, updatedBy: null };

export interface SiteHomeStore {
  get(): Promise<SiteHome>;
  put(next: { heroLead: HeroLead }, adminUid: string, now: number): Promise<void>;
}

export function parseSiteHome(raw: unknown): { heroLead: HeroLead } | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (Object.keys(value).some((key) => key !== "heroLead")) return null;
  return (HERO_LEADS as readonly unknown[]).includes(value["heroLead"]) ? { heroLead: value["heroLead"] as HeroLead } : null;
}

/** The setting, or the live page's when it cannot be read: the home page never waits on it. */
export async function readSiteHome(store: SiteHomeStore | undefined): Promise<SiteHome> {
  if (store === undefined) return DEFAULT_SITE_HOME;
  try { return await store.get(); } catch { return DEFAULT_SITE_HOME; }
}

/** What the public route says: the choice only, not who made it. */
export const publicSiteHome = (home: SiteHome): { heroLead: HeroLead } => ({ heroLead: home.heroLead });
