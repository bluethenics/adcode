/**
 * The first message the builder drafts from an advertiser's own site (lib/siteInfo.ts). It
 * is edited before it runs, but it is the first thing they see the product write for them,
 * so it has to read as a whole thought.
 */
import { describe, expect, it } from "vitest";
import { suggestHeadline } from "../src/lib/siteInfo";

describe("suggestHeadline", () => {
  it("keeps a first sentence that fits, without its full stop", () => {
    expect(suggestHeadline("Find the line that broke prod. Then fix it.")).toBe("Find the line that broke prod");
  });

  it("stops at the last clause that fits instead of mid-thought", () => {
    // Invented copy in the shape of a real homepage description.
    const line = "Join the most widely used, AI-assisted tracing platform where thousands of teams find slow queries before users do.";
    expect(suggestHeadline(line)).toBe("Join the most widely used, AI-assisted tracing platform");
  });

  it("takes a shorter whole clause over a cut in the middle of a phrase", () => {
    // ADCode's own description, which the builder cut to "...pays developers a share of its ad".
    expect(suggestHeadline("We build ADCode, a free code editor that pays developers a share of its ad revenue."))
      .toBe("We build ADCode, a free code editor");
    expect(suggestHeadline("Tracewell is an observability toolkit that helps small teams keep their services in good health around the clock"))
      .toBe("Tracewell is an observability toolkit");
  });

  it("never ends a word cut on a connecting word", () => {
    const line = "Tracewell gives small engineering teams one calm place to keep a close eye on the error budgets they run";
    const suggestion = suggestHeadline(line) ?? "";
    expect(suggestion.length).toBeLessThanOrEqual(80);
    expect(suggestion).toBe("Tracewell gives small engineering teams one calm place to keep a close eye");
    expect(line.startsWith(suggestion)).toBe(true);
  });

  it("returns nothing for an empty or missing description", () => {
    expect(suggestHeadline(null)).toBeNull();
    expect(suggestHeadline("  ")).toBeNull();
  });
});
