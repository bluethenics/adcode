import { describe, expect, it } from "vitest";
import { DOC_GUIDES } from "../src/lib/docsGuides";
import { DOC_SEED } from "../src/lib/docsSeed";

/*
 * Every feature gets a guide a person can follow (CLAUDE.md, "Every new feature must be
 * findable and documented"). A page without an entry here still renders, from text derived
 * off its help entry, which is how features shipped with a page nobody had written. This
 * fails the suite instead: a new help entry needs its guide in docsGuides.ts in the same
 * change, with real steps, concrete benefits and an honest comparison.
 */
describe("web docs guides", () => {
  it("every docs page has a written guide", () => {
    const missing = DOC_SEED.map((page) => page.slug).filter((slug) => DOC_GUIDES[slug] === undefined);
    expect(missing, "Write a guide in apps/web/src/lib/docsGuides.ts for each of these").toEqual([]);
  });

  it("every guide has numbered steps, benefits and a comparison", () => {
    const thin = Object.entries(DOC_GUIDES)
      .filter(([, guide]) => (guide.steps?.length ?? 0) < 2 || (guide.benefits?.length ?? 0) < 1 || (guide.betterThan ?? "").trim().length < 40)
      .map(([slug]) => slug);
    expect(thin).toEqual([]);
  });

  it("no guide is left for a page that no longer exists", () => {
    const slugs = new Set(DOC_SEED.map((page) => page.slug));
    expect(Object.keys(DOC_GUIDES).filter((slug) => !slugs.has(slug))).toEqual([]);
  });
});
