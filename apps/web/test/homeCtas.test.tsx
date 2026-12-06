import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/**
 * The home page's two ways in, now an admin choice. The default must be the live page: the
 * same two links, in the same order, with the same classes and words - only the tracking
 * attribute is new. The other choice swaps order and styles and nothing else.
 */
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: () => undefined, prefetch: () => undefined }) }));

const { HomeCtas } = await import("../src/components/HomeCtas");
const { leadPlacement, parseHeroLead } = await import("../src/lib/siteHome");

const links = (html: string): { href: string; className: string; text: string }[] =>
  [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*class="([^"]+)"[^>]*>(.*?)<\/a>|<a [^>]*class="([^"]+)"[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/g)]
    .map((m) => ({ href: m[1] ?? m[5] ?? "", className: m[2] ?? m[4] ?? "", text: (m[3] ?? m[6] ?? "").replace(/<[^>]+>/g, "").trim() }));

describe("the home page's lead button", () => {
  it("renders the live page by default: browser first and filled, desktop beside it", () => {
    const html = renderToStaticMarkup(<HomeCtas place="hero" lead="browser" />);
    expect(links(html)).toEqual([
      { href: expect.stringMatching(/^https:\/\//), className: "marketplace-primary", text: "Open ADCode in browser" },
      { href: "/versions", className: "marketplace-secondary", text: "Get the desktop app" },
    ]);
    expect(html).toContain("Build online, or use the desktop app for local projects.");
  });

  it("swaps order and styles when the desktop app leads", () => {
    expect(links(renderToStaticMarkup(<HomeCtas place="closing" lead="desktop" />)).map((link) => [link.text, link.className])).toEqual([
      ["Get the desktop app", "marketplace-primary"],
      ["Open ADCode in browser", "marketplace-secondary"],
    ]);
  });

  it("records presses under the lead they were shown with, and reads anything unknown as the live page", () => {
    expect(leadPlacement("hero", "browser")).toBe("hero");
    expect(leadPlacement("closing", "desktop")).toBe("closing-desktop-first");
    expect(parseHeroLead({ heroLead: "desktop" })).toBe("desktop");
    for (const raw of [null, {}, { heroLead: "advertise" }, "desktop"]) expect(parseHeroLead(raw)).toBe("browser");
  });
});
