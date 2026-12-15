import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const redesignCss = readFileSync(new URL("../src/app/home-studio.css", import.meta.url), "utf8");
const globalsCss = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");

// The transparent counter and its parent need to resolve light and dark mode together.
describe("DeveloperCounter theme", () => {
  it("shares the surrounding foreground and background instead of a second color scheme", () => {
    const styles = [...redesignCss.matchAll(/([^{}]*hero-dev-counter[^{}]*)\{([^}]+)\}/g)];
    expect(styles.length).toBeGreaterThan(0);
    const digits = styles.find((m) => m[1]?.trim() === ".hero-dev-counter-value");
    expect(digits?.[2]).toContain("color: var(--fg)");
    for (const style of styles) expect(style[2]).not.toMatch(/color-scheme:|(?:^|\s)color:\s*#|--dev-/);
    expect(redesignCss).toMatch(/\.funding \.activity \{[^}]*color: var\(--dim\)/);
  });

  it("uses visible colors for the live status in light and dark mode", () => {
    expect(redesignCss).toMatch(/\.hero-dev-counter-live i \{[^}]*background: light-dark\(#[a-f0-9]+, #[a-f0-9]+\)/);
    expect(redesignCss).toMatch(/\.activity \[aria-busy="true"\] i \{ background: var\(--line\)/);
  });

  it("has no competing body color-scheme override outside the theme system", () => {
    // redesign.css owns the themed `body { color-scheme: var(--appearance-scheme) }`.
    // A second bare rule here would force a dark subtree inside light mode and
    // split raw light-dark() uses from inherited theme vars again.
    expect(globalsCss.includes("body { color-scheme: dark; }")).toBe(false);
  });
});
