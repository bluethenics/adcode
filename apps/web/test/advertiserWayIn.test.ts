/**
 * Every public page offers advertisers a way in of its own (2026-12-03), on top of the
 * footer band every page carries: a callout written for that page, a match badge, the quote,
 * or a link into the builder. A new page without one fails here instead of quietly becoming
 * a page that sells nothing.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const APP = fileURLToPath(new URL("../src/app", import.meta.url));
const COMPONENTS = fileURLToPath(new URL("../src/components", import.meta.url));
/** Internal tools and sign-in handoffs: nobody arrives there to be sold anything. */
const INTERNAL = new Set(["admin", "desktop-sign-in", "email-preview", "loader-preview"]);
/** Shared bodies that carry the way in for the pages that render them. */
const SHARED: Record<string, string> = { LandingArticle: "LandingArticle.tsx", DashboardBody: "DashboardBody.tsx" };
const WAY_IN = /AdvertiserCallout|AdvertiseLink|AdvertiserQuote|MatchOffer|ReferAdvertiser|BringAnAdvertiser/;

describe("advertiser ways in", () => {
  it("are on every public page, besides the footer band", () => {
    const missing: string[] = [];
    for (const entry of readdirSync(APP, { withFileTypes: true })) {
      if (!entry.isDirectory() || INTERNAL.has(entry.name) || entry.name.startsWith("_") || entry.name.startsWith("(")) continue;
      const page = join(APP, entry.name, "page.tsx");
      if (!existsSync(page)) continue;
      const files = readdirSync(join(APP, entry.name), { recursive: true }).map(String).filter((name) => /\.tsx$/.test(name));
      const source = files.map((name) => readFileSync(join(APP, entry.name, name), "utf8")).join("\n");
      const shared = Object.entries(SHARED).filter(([name]) => source.includes(name)).map(([, file]) => readFileSync(join(COMPONENTS, file), "utf8")).join("\n");
      if (!WAY_IN.test(source + shared)) missing.push(entry.name);
    }
    expect(missing).toEqual([]);
  });

  it("keeps the footer band on every page", () => {
    expect(readFileSync(join(COMPONENTS, "Footer.tsx"), "utf8")).toContain("<AdvertiserBand />");
  });
});
