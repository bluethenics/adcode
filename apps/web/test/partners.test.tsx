import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Home from "../src/app/page";
// The home page reads its lead button from the API; here it is the live page's default.
vi.mock("../src/lib/siteHomeRead", () => ({ readHeroLead: async () => "browser" }));
import { Partners } from "../src/components/Partners";
import { PARTNERS } from "../src/lib/partners";

const publicFile = (src: string): string => fileURLToPath(new URL(`../public${src}`, import.meta.url));

describe("partners", () => {
  it("lists Tagflow AI, Heabsy and Bluethenics, each linked to its site with what it does", () => {
    const markup = renderToStaticMarkup(<Partners />);
    for (const [name, href] of [["Tagflow AI", "https://tagflow-ai.com"], ["Heabsy", "https://heabsy.com"], ["Bluethenics", "https://bluethenics.com"]]) {
      expect(markup).toContain(`${name}</span>`);
      expect(markup).toContain(`href="${href}"`);
    }
    expect((markup.match(/class="partner-role"/g) ?? []).length).toBe(PARTNERS.length);
    expect(markup).toContain('rel="noreferrer"');
  });

  it("puts supported agents between the keyboard and demo, with pausable movement and one accessible list", async () => {
    const markup = renderToStaticMarkup(await Home());
    const strip = markup.indexOf('aria-labelledby="works-with"');
    expect(markup.indexOf('aria-label="F1 Select Claude Code"')).toBeGreaterThan(-1);
    expect(strip).toBeGreaterThan(markup.indexOf('aria-label="F1 Select Claude Code"'));
    expect(markup.indexOf('id="product"')).toBeGreaterThan(strip);
    const row = markup.slice(strip, markup.indexOf("</section>", strip));
    expect(row).toContain('aria-label="Pause logo animation"');
    expect(row.match(/aria-label="Supported coding agents"/g)).toHaveLength(1);
    expect(row).toContain('class="copy" aria-hidden="true"');
    const logos = [...row.matchAll(/src="(\/agents\/[a-z]+\.svg)"/g)].map((match) => match[1]!);
    expect(new Set(logos).size).toBe(9);
    expect(logos.slice(9)).toEqual(logos.slice(0, 9));
    for (const src of new Set(logos)) expect(existsSync(publicFile(src)), src).toBe(true);
  });

  it("never points at a logo that is not committed, and links only over https", () => {
    for (const partner of PARTNERS) {
      expect(partner.name.trim().length).toBeGreaterThan(0);
      expect(partner.href.startsWith("https://")).toBe(true);
      for (const logo of [partner.logo, partner.logoDark]) {
        if (logo === undefined) continue;
        expect(existsSync(publicFile(logo.src)), logo.src).toBe(true);
        if (logo.src.endsWith(".svg")) expect(readFileSync(publicFile(logo.src), "utf8")).not.toMatch(/<script|on\w+=/i);
      }
    }
  });

  it("prints a wordmark partner's name for screen readers only, beside its logo", () => {
    const markup = renderToStaticMarkup(<Partners />);
    expect(markup).toContain('class="partner-name partner-name-hidden">Heabsy</span>');
    expect(markup).toContain('class="partner-name">Tagflow AI</span>');
    expect(markup).toContain('src="/partners/tagflow-dark.png"');
    expect(markup).toContain('class="partner-logo partner-logo-wordmark partner-logo-dark"');
  });

  it("draws only logos that exist, and the name either way", () => {
    const markup = renderToStaticMarkup(<Partners />);
    const logos = PARTNERS.reduce((sum, partner) => sum + (partner.logo ? 1 : 0) + (partner.logoDark ? 1 : 0), 0);
    expect((markup.match(/<img /g) ?? []).length).toBe(logos);
    expect((markup.match(/class="partner-name[ "]/g) ?? []).length).toBe(PARTNERS.length);
  });
});
