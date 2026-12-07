/**
 * The campaign builder's read of an advertiser's own site (`GET /v1/site-info`,
 * services/api siteInfo.ts): the brand name, a line of description and a logo, so a new
 * advertiser types an address and gets a card that already looks like theirs.
 */

export interface SiteInfo {
  url: string;
  brand: string | null;
  description: string | null;
  themeColor: string | null;
  logo: { dataUrl: string; source: string } | null;
}

export type SiteInfoResult = { ok: true; info: SiteInfo } | { ok: false; reason: "unreadable" | "busy" | "invalid" | "offline" };

function parse(raw: unknown): SiteInfo | null {
  if (typeof raw !== "object" || raw === null) return null;
  const value = raw as Record<string, unknown>;
  const text = (key: string) => (typeof value[key] === "string" && (value[key] as string).length > 0 ? (value[key] as string) : null);
  if (typeof value["url"] !== "string") return null;
  const logo = value["logo"] as { dataUrl?: unknown; source?: unknown } | null | undefined;
  return {
    url: value["url"],
    brand: text("brand"),
    description: text("description"),
    themeColor: text("themeColor"),
    logo: logo !== null && logo !== undefined && typeof logo.dataUrl === "string" && /^data:image\//.test(logo.dataUrl) && typeof logo.source === "string"
      ? { dataUrl: logo.dataUrl, source: logo.source }
      : null,
  };
}

export async function fetchSiteInfo(url: string, signal?: AbortSignal): Promise<SiteInfoResult> {
  try {
    const response = await fetch(`/v1/site-info?url=${encodeURIComponent(url)}`, { ...(signal === undefined ? {} : { signal }) });
    if (response.status === 429) return { ok: false, reason: "busy" };
    if (response.status === 400) return { ok: false, reason: "invalid" };
    if (!response.ok) return { ok: false, reason: "unreadable" };
    const info = parse(await response.json());
    return info === null ? { ok: false, reason: "unreadable" } : { ok: true, info };
  } catch {
    return { ok: false, reason: signal?.aborted === true ? "unreadable" : "offline" };
  }
}

/** Where a long sentence can stop and still read as a whole thought. */
const CLAUSE = /,\s|;\s|\s[-–—]\s|\s(?=(?:where|that|which|who|so|while|because|and|with)\s)/gi;
/** Words a cut line must not end on: "a platform where" reads as broken. */
const DANGLING = /\s+(?:where|that|which|who|so|and|or|but|the|a|an|of|to|for|with|in|on|by|from|at|as|your|our|its|their|is|are|we|you)$/i;

/**
 * A first message for the card from the site's own description: its first sentence, and
 * when that runs long, the last clause that fits, or else a word cut that doesn't end on
 * "where" or "the". A starting point the advertiser edits, never a final line.
 *
 * A shorter clause beats a word cut: "We build ADCode, a free code editor" reads as a whole
 * thought, where the 80-character cut "...pays developers a share of its ad" reads as broken.
 */
export function suggestHeadline(description: string | null, max = 80): string | null {
  if (description === null) return null;
  const first = description.split(/(?<=[.!?])\s+/)[0]?.trim() ?? "";
  const line = first.replace(/[.!]+$/, "");
  if (line.length < 3) return null;
  if (line.length <= max) return line;
  let clause = -1;
  let shorter = -1;
  for (const match of line.matchAll(CLAUSE)) {
    if (match.index > max) break;
    if (match.index >= max * 0.5) clause = match.index;
    else if (match.index >= max * 0.4) shorter = match.index;
  }
  if (clause < 0) clause = shorter;
  if (clause > 0) return line.slice(0, clause).replace(/[\s,;:–—-]+$/, "");
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  let words = (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:–—-]+$/, "");
  while (DANGLING.test(words)) words = words.replace(DANGLING, "").replace(/[\s,;:–—-]+$/, "");
  return words;
}
