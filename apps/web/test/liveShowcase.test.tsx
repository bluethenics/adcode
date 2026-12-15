import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import Home from "../src/app/page";
// The home page reads its lead button from the API; here it is the live page's default.
vi.mock("../src/lib/siteHomeRead", () => ({ readHeroLead: async () => "browser" }));
import { DocsShowcase, FEATURED_DOCS } from "../src/components/DocsShowcase";
import { LiveAgentsShowcase } from "../src/components/LiveAgentsShowcase";
import { LiveRecording } from "../src/components/LiveRecording";
import { DOC_SEED } from "../src/lib/docsSeed";
import { liveRecording } from "../src/lib/liveRecording";

const at = (markup: string, needle: string): number => {
  const index = markup.indexOf(needle);
  expect(index, needle).toBeGreaterThan(-1);
  return index;
};

describe("the homepage connects a working demo with the guides", () => {
  it("lets a visitor try the sample, see the real editor, and pick a next task", async () => {
    const markup = renderToStaticMarkup(await Home());
    expect(at(markup, 'id="product"')).toBeLessThan(at(markup, 'class="product-screens"'));
    expect(markup).toContain('aria-label="Interactive editor demo with sample data"');
    expect(markup).toContain("Apply change");
    expect(markup).toContain('src="/images/adcode3/editor-lsp.png"');
    for (const slug of ["multi-agent-worktrees-and-providers", "built-in-editor-lsp-and-git-blame", "adcode-3-phone-remote", "whats-new-3-1"]) {
      expect(markup).toContain(`href="/docs/${slug}"`);
      expect(existsSync(new URL(`../../../docs/features/web/${slug}.md`, import.meta.url))).toBe(true);
    }
    expect(at(markup, 'id="advertise"')).toBeLessThan(at(markup, 'id="faq"'));
    expect(at(markup, 'id="faq"')).toBeLessThan(at(markup, 'id="start-heading"'));
  });
});

describe("the agents tour", () => {
  it("renders the whole story as one still frame before any script runs", () => {
    const markup = renderToStaticMarkup(<LiveAgentsShowcase />);
    expect(markup).toContain("Your agents,");
    expect(markup).toContain("01 / 04");
    expect(markup).toContain("04 / 04");
    expect(markup).toContain("Checks passed");
    expect(markup).toContain("Unverified");
    expect(markup).toContain("Project memory");
    // The four points are buttons, so the stage can be driven from the keyboard.
    expect(markup.match(/<button type="button" aria-pressed=/g)).toHaveLength(4);
  });
});

describe("the recording", () => {
  it("plays muted and inline, has a poster, and says the model was scripted", () => {
    const markup = renderToStaticMarkup(<LiveRecording />);
    expect(markup).toMatch(/<video[^>]*muted/);
    expect(markup).toMatch(/<video[^>]*loop/);
    expect(markup).toMatch(/<video[^>]*playsInline|<video[^>]*playsinline/i);
    expect(markup).toContain(`poster="${liveRecording.poster}"`);
    expect(markup).toContain('type="video/webm"');
    expect(markup).toContain('type="video/mp4"');
    expect(markup).toContain("scripted for the recording");
  });

  it("points at files that exist", () => {
    for (const file of [liveRecording.poster, liveRecording.webm, liveRecording.mp4]) {
      expect(existsSync(new URL(`../public${file}`, import.meta.url)), file).toBe(true);
    }
  });
});

describe("the docs, last on the page", () => {
  it("links only to guides that exist", () => {
    const slugs = new Set(DOC_SEED.map((doc) => doc.slug));
    for (const slug of FEATURED_DOCS) expect(slugs.has(slug), slug).toBe(true);
    const markup = renderToStaticMarkup(<DocsShowcase />);
    for (const slug of FEATURED_DOCS) expect(markup).toContain(`href="/docs/${slug}"`);
    expect(markup).toContain('href="/docs"');
  });
});
