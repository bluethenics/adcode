/**
 * The site reader (siteInfo.ts, 2026-12-02): the campaign builder reads an advertiser's
 * brand, description and logo from the address they type, and must never become a way to
 * make the API fetch something private.
 */
import { describe, expect, it } from "vitest";
import { brandFromTitle, fetchable, parseSiteHtml, parseSiteUrl, readSiteInfo } from "../src/siteInfo.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { createMemoryStore } from "../src/memoryStore.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...new Array(64).fill(7)]);

const PAGE = `<!doctype html><html><head>
  <title>Tracewell | Find the line that broke prod</title>
  <meta property="og:site_name" content="Tracewell">
  <meta name="description" content="Tracewell points at the exact line &amp; commit that broke production, in under a minute.">
  <meta name="theme-color" content="#0E7A5F">
  <link rel="mask-icon" href="/safari.svg">
  <link rel="icon" href="/favicon-32.png" sizes="32x32" type="image/png">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <meta property="og:image" content="https://tracewell.dev/banner.png">
</head><body>hello</body></html>`;

/** A pretend web: each URL answers with what the map says, and the requests are recorded. */
function web(routes: Record<string, () => Response>) {
  const asked: string[] = [];
  const fetchImpl = (async (input: string | URL | Request) => {
    const href = String(input);
    asked.push(href);
    const route = routes[href];
    return route === undefined ? new Response("missing", { status: 404 }) : route();
  }) as typeof fetch;
  return { fetchImpl, asked };
}

const html = (body: string) => () => new Response(body, { headers: { "content-type": "text/html; charset=utf-8" } });
const png = () => () => new Response(PNG, { headers: { "content-type": "image/png" } });

describe("which addresses it will read", () => {
  it("adds https to a bare domain and accepts ordinary public sites", () => {
    expect(parseSiteUrl("tracewell.dev")?.href).toBe("https://tracewell.dev/");
    expect(parseSiteUrl("https://www.tracewell.dev/developers?ref=x")?.hostname).toBe("www.tracewell.dev");
  });

  it("refuses anything that could point inside a network", () => {
    for (const raw of [
      "http://tracewell.dev", "https://localhost", "https://127.0.0.1", "https://10.0.0.8/admin", "https://169.254.169.254/latest/meta-data",
      "https://[::1]/", "https://0x7f000001", "https://2130706433", "https://intranet", "https://db.internal", "https://printer.local",
      "https://tracewell.dev:8443", "https://user:pass@tracewell.dev", "ftp://tracewell.dev", "javascript:alert(1)", "", 42, null,
    ]) expect(parseSiteUrl(raw), String(raw)).toBeNull();
  });
});

describe("reading a page's head", () => {
  const base = new URL("https://tracewell.dev/");

  it("finds the brand, the description, the colour and the best logo first", () => {
    const parsed = parseSiteHtml(PAGE, base);
    expect(parsed).toMatchObject({ brand: "Tracewell", themeColor: "#0e7a5f" });
    expect(parsed.description).toBe("Tracewell points at the exact line & commit that broke production, in under a minute.");
    expect(parsed.icons.map((icon) => icon.href)).toEqual([
      "https://tracewell.dev/apple-touch-icon.png",
      "https://tracewell.dev/favicon-32.png",
      "https://tracewell.dev/favicon.ico",
      "https://tracewell.dev/banner.png",
    ]);
  });

  it("names the site from its title when nothing else does", () => {
    expect(brandFromTitle("Find the line that broke prod - Tracewell", "tracewell.dev")).toBe("Tracewell");
    expect(brandFromTitle("Pip Hosting: fast Python hosting", "piphost.io")).toBe("Pip Hosting");
    expect(parseSiteHtml("<title>Acme</title>", base).brand).toBe("Acme");
  });

  it("never offers a logo on a private host, even when the page links one", () => {
    const parsed = parseSiteHtml(`<link rel="icon" href="https://10.0.0.1/x.png" sizes="192x192"><link rel="icon" href="data:image/png;base64,AAAA">`, base);
    expect(parsed.icons.map((icon) => icon.href)).toEqual(["https://tracewell.dev/favicon.ico"]);
  });

  it("is safe to feed anything", () => {
    expect(() => parseSiteHtml("<meta content=\"x\" property=og:title><link rel=icon href='/a.png'><title>", base)).not.toThrow();
    expect(fetchable(new URL("https://tracewell.dev/"))).toBe(true);
  });
});

describe("fetching", () => {
  it("returns the brand, description and the logo as a data URL", async () => {
    const { fetchImpl } = web({
      "https://tracewell.dev/": html(PAGE),
      "https://tracewell.dev/apple-touch-icon.png": png(),
    });
    const info = await readSiteInfo(new URL("https://tracewell.dev/"), fetchImpl);
    expect(info).toMatchObject({ url: "https://tracewell.dev/", brand: "Tracewell", themeColor: "#0e7a5f" });
    expect(info?.logo?.dataUrl.startsWith("data:image/png;base64,iVBORw0KGgo")).toBe(true);
    expect(info?.logo?.source).toBe("https://tracewell.dev/apple-touch-icon.png");
  });

  it("falls through to the next logo when one is missing or not an image", async () => {
    const { fetchImpl } = web({
      "https://tracewell.dev/": html(PAGE),
      "https://tracewell.dev/apple-touch-icon.png": () => new Response("<html>", { headers: { "content-type": "text/html" } }),
      "https://tracewell.dev/favicon-32.png": png(),
    });
    expect((await readSiteInfo(new URL("https://tracewell.dev/"), fetchImpl))?.logo?.source).toBe("https://tracewell.dev/favicon-32.png");
  });

  it("follows a redirect to a public host, and refuses one into a private network", async () => {
    const ok = web({
      "https://tracewell.dev/": () => new Response(null, { status: 301, headers: { location: "https://www.tracewell.dev/" } }),
      "https://www.tracewell.dev/": html("<title>Tracewell</title>"),
    });
    expect((await readSiteInfo(new URL("https://tracewell.dev/"), ok.fetchImpl))?.url).toBe("https://www.tracewell.dev/");

    const sneaky = web({ "https://tracewell.dev/": () => new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest/meta-data/" } }) });
    expect(await readSiteInfo(new URL("https://tracewell.dev/"), sneaky.fetchImpl)).toBeNull();
    expect(sneaky.asked).toEqual(["https://tracewell.dev/"]);
  });

  it("stops after three redirects, and gives up on a page that is not HTML", async () => {
    const loop = web({
      "https://a.dev/": () => new Response(null, { status: 302, headers: { location: "https://b.dev/" } }),
      "https://b.dev/": () => new Response(null, { status: 302, headers: { location: "https://a.dev/" } }),
    });
    expect(await readSiteInfo(new URL("https://a.dev/"), loop.fetchImpl)).toBeNull();
    expect(loop.asked.length).toBe(4);
    const pdf = web({ "https://a.dev/": () => new Response("%PDF", { headers: { "content-type": "application/pdf" } }) });
    expect(await readSiteInfo(new URL("https://a.dev/"), pdf.fetchImpl)).toBeNull();
  });

  it("will not download a logo bigger than its ceiling", async () => {
    const { fetchImpl } = web({
      "https://tracewell.dev/": html(`<link rel="apple-touch-icon" href="/huge.png">`),
      "https://tracewell.dev/huge.png": () => new Response(new Uint8Array(600 * 1024), { headers: { "content-type": "image/png" } }),
    });
    expect((await readSiteInfo(new URL("https://tracewell.dev/"), fetchImpl))?.logo).toBeNull();
  });
});

describe("over HTTP", () => {
  it("answers anybody, refuses a private address, and slows down a crawler", async () => {
    const { fetchImpl } = web({ "https://tracewell.dev/": html(PAGE), "https://tracewell.dev/apple-touch-icon.png": png() });
    const handle = createFetchHandler({ store: createMemoryStore(), clock: { now: () => Date.UTC(2026, 11, 2) }, verifier: { async verify(token) { return { uid: token, claims: {} }; } }, siteFetch: fetchImpl });
    const ask = (url: string) => handle(new Request(`https://api.example.com/v1/site-info?url=${encodeURIComponent(url)}`, { headers: { "cf-connecting-ip": "203.0.113.9" } }));

    const found = await ask("tracewell.dev");
    expect(found.status).toBe(200);
    expect(await found.json()).toMatchObject({ brand: "Tracewell" });
    expect((await ask("https://127.0.0.1/")).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < 9; i++) statuses.push((await ask("tracewell.dev")).status);
    expect(statuses).toContain(429);
  });
});
