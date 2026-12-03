/**
 * What an advertiser's own website says about it: the brand name, a line of description and
 * a logo, read from the page they typed into the campaign builder so they do not have to
 * type or upload what their site already says (2026-12-02).
 *
 * This fetches a URL a visitor chose, so it is careful in the ways that matter:
 *  - https on the default port only, to a public-looking host name: no IP addresses, no
 *    single-label or internal names. Every redirect is checked the same way before it is
 *    followed, and there are at most three.
 *  - Nothing is sent but a plain GET: no cookies, no credentials, no body.
 *  - A ceiling on time and on bytes, for the page and for the logo.
 *  - What comes back is three short strings and one image, never the page. An SVG logo is
 *    returned for the browser to draw into a PNG; the API still stores only PNG, JPEG or
 *    WebP (`logoSource` in contract.ts), so no SVG ever reaches a card.
 *
 * Parsing is by pattern, not a DOM: the Worker has none, and the head of a page is regular
 * enough for the five things read here.
 */

export interface SiteInfo {
  url: string;
  brand: string | null;
  description: string | null;
  themeColor: string | null;
  logo: { dataUrl: string; source: string } | null;
}

export interface SiteIcon {
  href: string;
  kind: "apple-touch-icon" | "icon" | "og-image" | "favicon";
  size: number;
  svg: boolean;
}

export interface ParsedSite {
  brand: string | null;
  description: string | null;
  themeColor: string | null;
  icons: SiteIcon[];
}

const PAGE_BYTES = 512 * 1024;
const LOGO_BYTES = 512 * 1024;
const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;
const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/x-icon", "image/vnd.microsoft.icon", "image/svg+xml"]);
const BLOCKED_SUFFIX = /(?:^|\.)(?:localhost|local|localdomain|internal|intranet|lan|home|corp|arpa|test|invalid|example|onion)$/;

/** The page to read, made https if no scheme was typed, or null when it is not one we will fetch. */
export function parseSiteUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  return fetchable(url) ? url : null;
}

/** Whether a URL is one this module may request: https, default port, a public-looking name. */
export function fetchable(url: URL): boolean {
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "") return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (host.includes(":") || host.startsWith("[")) return false; // IPv6 literal
  if (/^\d+(?:\.\d+){3}$/.test(host) || /^0x[0-9a-f]+$/i.test(host) || /^\d+$/.test(host)) return false; // IPv4 in any spelling
  if (!host.includes(".") || BLOCKED_SUFFIX.test(host)) return false;
  return /^[a-z0-9.-]+$/.test(host);
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", mdash: "-", ndash: "-", middot: "·", rsquo: "'", lsquo: "'", rdquo: "\"", ldquo: "\"", hellip: "..." };

function decode(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] === "#") {
        const point = code[1] === "x" || code[1] === "X" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
        return Number.isFinite(point) && point > 0 && point < 0x110000 ? String.fromCodePoint(point) : "";
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function attributes(tag: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const match of tag.matchAll(/([a-z_:][-a-z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi)) {
    const name = (match[1] ?? "").toLowerCase();
    if (!(name in found)) found[name] = match[2] ?? match[3] ?? match[4] ?? "";
  }
  return found;
}

function clip(text: string | null, max: number): string | null {
  if (text === null || text.length === 0) return null;
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:-]+$/, "")}…`;
}

/** "Tracewell | Find the line that broke prod" → "Tracewell": the part of a title that names the site. */
export function brandFromTitle(title: string, host: string): string | null {
  const parts = title.split(/\s+[|·•–—-]\s+|:\s+/).map((part) => part.trim()).filter((part) => part.length > 0);
  if (parts.length === 0) return null;
  const label = (host.replace(/^www\./, "").split(".")[0] ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const named = parts.find((part) => label.length > 1 && part.toLowerCase().replace(/[^a-z0-9]/g, "").includes(label));
  const pick = named ?? (parts.length > 1 ? parts.reduce((a, b) => (b.length < a.length ? b : a)) : parts[0]);
  return pick === undefined ? null : clip(pick, 40);
}

function sizeOf(sizes: string | undefined): number {
  if (sizes === undefined) return 0;
  if (/any/i.test(sizes)) return 512;
  return Math.max(0, ...[...sizes.matchAll(/(\d+)\s*x\s*(\d+)/gi)].map((match) => Math.min(Number(match[1]), Number(match[2]))));
}

/** The brand, description, colour and logo candidates a page's head offers, best logo first. */
export function parseSiteHtml(html: string, base: URL): ParsedSite {
  const head = html.slice(0, PAGE_BYTES);
  const meta = new Map<string, string>();
  for (const match of head.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const key = (attrs["property"] ?? attrs["name"] ?? attrs["itemprop"] ?? "").toLowerCase();
    if (key.length > 0 && attrs["content"] !== undefined && !meta.has(key)) meta.set(key, decode(attrs["content"]));
  }
  const title = decode(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "");
  const named = meta.get("og:site_name") ?? meta.get("application-name") ?? meta.get("apple-mobile-web-app-title") ?? null;
  const brand = clip(named !== null && named.length > 0 ? named : null, 40) ?? brandFromTitle(title || meta.get("og:title") || meta.get("twitter:title") || "", base.hostname);
  const description = clip(meta.get("og:description") || meta.get("description") || meta.get("twitter:description") || null, 300);
  const color = meta.get("theme-color") ?? null;
  const themeColor = color !== null && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color.toLowerCase() : null;

  const icons: SiteIcon[] = [];
  const add = (href: string | undefined, kind: SiteIcon["kind"], size: number, type?: string) => {
    if (href === undefined || href.trim().length === 0 || /^data:/i.test(href.trim())) return;
    let resolved: URL;
    try { resolved = new URL(decode(href), base); } catch { return; }
    if (!fetchable(resolved) || icons.some((icon) => icon.href === resolved.href)) return;
    icons.push({ href: resolved.href, kind, size, svg: /svg/i.test(type ?? "") || /\.svg(?:$|\?)/i.test(resolved.pathname) });
  };
  for (const match of head.matchAll(/<link\b[^>]*>/gi)) {
    const attrs = attributes(match[0]);
    const rel = (attrs["rel"] ?? "").toLowerCase().split(/\s+/);
    if (rel.includes("mask-icon")) continue; // one colour, meant for Safari's pinned tabs
    if (rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed")) add(attrs["href"], "apple-touch-icon", sizeOf(attrs["sizes"]) || 180, attrs["type"]);
    else if (rel.includes("icon")) add(attrs["href"], "icon", sizeOf(attrs["sizes"]), attrs["type"]);
  }
  add("/favicon.ico", "favicon", 16);
  add(meta.get("og:image"), "og-image", 0);

  /*
   * Best first: a square raster big enough to stay sharp at 128px, then a vector, then the
   * small ones. An og:image is last: it is usually a wide banner, not a mark.
   */
  const score = (icon: SiteIcon) => {
    if (icon.kind === "og-image") return -1;
    if (icon.svg) return 300;
    if (icon.size >= 64) return 1000 + Math.min(icon.size, 512);
    if (icon.kind === "favicon") return 1;
    return 100 + icon.size;
  };
  icons.sort((a, b) => score(b) - score(a));
  return { brand, description, themeColor, icons };
}

/** Reads at most `limit` bytes of a body, or null when it is bigger. */
async function readCapped(response: Response, limit: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > limit) return null;
  if (response.body === null) return new Uint8Array();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) { await reader.cancel().catch(() => undefined); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
  return out;
}

/** A GET that follows at most three redirects, each to a host we would fetch directly. */
async function guardedGet(url: URL, fetchImpl: typeof fetch, accept: string, signal: AbortSignal): Promise<{ response: Response; url: URL } | null> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetchImpl(current.href, {
      method: "GET",
      redirect: "manual",
      signal,
      headers: { accept, "user-agent": "ADCodeSiteReader/1.0 (+https://adcode.dev/advertisers)" },
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (location === null) return null;
      let next: URL;
      try { next = new URL(location, current); } catch { return null; }
      if (!fetchable(next)) return null;
      current = next;
      continue;
    }
    return response.ok ? { response, url: current } : null;
  }
  return null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

/** The first candidate that answers with an image of a kind the browser can draw, as a data URL. */
async function fetchLogo(icons: readonly SiteIcon[], fetchImpl: typeof fetch, signal: AbortSignal): Promise<SiteInfo["logo"]> {
  for (const icon of icons.slice(0, 4)) {
    try {
      const got = await guardedGet(new URL(icon.href), fetchImpl, "image/avif,image/webp,image/png,image/svg+xml,image/*;q=0.8", signal);
      if (got === null) continue;
      const type = (got.response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
      if (!LOGO_TYPES.has(type)) { await got.response.body?.cancel().catch(() => undefined); continue; }
      const bytes = await readCapped(got.response, LOGO_BYTES);
      if (bytes === null || bytes.length < 32) continue;
      return { dataUrl: `data:${type};base64,${toBase64(bytes)}`, source: got.url.href };
    } catch {
      // The next candidate, then nothing: a missing logo is the advertiser's to add.
    }
  }
  return null;
}

/** Reads the page and its logo. Null when the page cannot be read at all. */
export async function readSiteInfo(url: URL, fetchImpl: typeof fetch = fetch): Promise<SiteInfo | null> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const got = await guardedGet(url, fetchImpl, "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1", signal);
    if (got === null) return null;
    const type = (got.response.headers.get("content-type") ?? "").toLowerCase();
    if (!type.includes("html")) { await got.response.body?.cancel().catch(() => undefined); return null; }
    // A page bigger than the cap is still read: the head is what matters, and it comes first.
    const bytes = await readCapped(got.response, PAGE_BYTES * 4);
    if (bytes === null) return null;
    const parsed = parseSiteHtml(new TextDecoder().decode(bytes.subarray(0, PAGE_BYTES)), got.url);
    const logo = await fetchLogo(parsed.icons, fetchImpl, signal);
    return { url: got.url.href, brand: parsed.brand, description: parsed.description, themeColor: parsed.themeColor, logo };
  } catch {
    return null;
  }
}
