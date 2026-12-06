/**
 * The home page's lead button, chosen in Admin > Analytics > Conversion (API: siteHome.ts).
 * 'browser' is the live page - "Open ADCode in browser" first - and every fallback.
 *
 * Client-safe: the server read is in `siteHomeRead.ts`, which brings the in-process API along.
 */
export type HeroLead = "browser" | "desktop";

export const parseHeroLead = (raw: unknown): HeroLead =>
  typeof raw === "object" && raw !== null && (raw as { heroLead?: unknown }).heroLead === "desktop" ? "desktop" : "browser";

/**
 * The placement a press is recorded under: the button's place, plus the lead it was shown
 * under when that is not the live page's, so the conversion report can compare the two.
 */
export const leadPlacement = (place: "hero" | "closing", lead: HeroLead): string => (lead === "desktop" ? `${place}-desktop-first` : place);
