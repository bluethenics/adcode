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

/**
 * A first message for the card from the site's own description: its first sentence, cut at
 * a word to fit. A starting point the advertiser edits, never a final line.
 */
export function suggestHeadline(description: string | null, max = 80): string | null {
  if (description === null) return null;
  const first = description.split(/(?<=[.!?])\s+/)[0]?.trim() ?? "";
  const line = first.replace(/[.!]+$/, "");
  if (line.length < 3) return null;
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return (space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:-]+$/, "");
}
