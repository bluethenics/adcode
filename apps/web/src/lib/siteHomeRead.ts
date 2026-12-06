/**
 * The home page's server-side read of its lead button. Kept apart from `siteHome.ts` because
 * `readApi` brings the in-process API with it: a server page may pay for that, a browser
 * bundle must not. Any failure - API down, migration not applied - is the live page.
 */
import { readApi } from "./apiRead";
import { parseHeroLead, type HeroLead } from "./siteHome";

export async function readHeroLead(): Promise<HeroLead> {
  try {
    const response = await readApi("/v1/site-home", 60);
    return response.ok ? parseHeroLead(await response.json()) : "browser";
  } catch {
    return "browser";
  }
}
