import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppShowcase } from "../src/components/AppShowcase";
import { ADCODE3_SHOTS } from "../src/lib/showcase";

describe("the hero showcases ADCode 3.0", () => {
  const markup = renderToStaticMarkup(<AppShowcase />);

  it("renders the interactive ADCode 3.0 studio and view tabs", () => {
    expect(markup).toContain("ADCode 3.0");
    expect(markup).toContain("Agent studio");
    expect(markup).toContain("Claude Code");
    expect(markup).toContain("OpenCode");
    for (const shot of ADCODE3_SHOTS) {
      expect(markup).toContain(shot.label.replaceAll("&", "&amp;"));
    }
  });

  it("does not reference the old ADCode 2.8 hero videos", () => {
    expect(markup).not.toContain("hero-dark.mp4");
    expect(markup).not.toContain("hero-light.mp4");
  });

  it("points at ADCode 3.0 screenshot files that exist on disk", () => {
    for (const shot of ADCODE3_SHOTS) {
      expect(existsSync(new URL(`../public${shot.src}`, import.meta.url)), shot.src).toBe(true);
    }
  });
});
