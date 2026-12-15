import { existsSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppShowcase } from "../src/components/AppShowcase";
import { ADCODE3_SHOTS } from "../src/lib/showcase";

describe("the ADCode desktop showcase", () => {
  const markup = renderToStaticMarkup(<AppShowcase />);

  it("shows the current studio with an update settings capture from 3.1", () => {
    expect(markup).toContain("ADCode 3.1");
    expect(ADCODE3_SHOTS.find((shot) => shot.id === "updates")?.version).toBe("3.1");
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

  it("points at screenshots that exist on disk", () => {
    for (const shot of ADCODE3_SHOTS) {
      expect(existsSync(new URL(`../public${shot.src}`, import.meta.url)), shot.src).toBe(true);
    }
  });
});
