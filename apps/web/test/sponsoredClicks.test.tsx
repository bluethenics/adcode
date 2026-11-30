import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CARD_CLICK_GUARD_MS, newCardId, reportNetworkClick, watchCardClicks } from "../src/lib/sponsoredNetworks";
import { NetworkMixPanel, SponsorLinesPanel, newAdNetwork, type AdNetworkView } from "../src/components/AdNetworksAdmin";

// `target instanceof Element` needs an Element class in the node test environment.
(globalThis as { Element?: unknown }).Element ??= class {};

/** Just enough of an element and a click for the card's click watcher. */
function stage() {
  let listener: ((event: MouseEvent) => void) | null = null;
  const link = Object.create((globalThis as unknown as { Element: { prototype: object } }).Element.prototype) as { closest: () => unknown };
  link.closest = () => link;
  const box = {
    contains: () => true,
    addEventListener: (_type: string, handler: (event: MouseEvent) => void) => { listener = handler; },
    removeEventListener: () => { listener = null; },
  } as unknown as HTMLElement;
  const click = (isTrusted: boolean) => {
    const event = { target: link, isTrusted, prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    listener?.(event as unknown as MouseEvent);
    return event;
  };
  return { box, click };
}

describe("a card's clicks", () => {
  it("counts the first real click once, and stops a slip as the card arrives", () => {
    const { box, click } = stage();
    let now = 1_000;
    let counted = 0;
    const stop = watchCardClicks(box, 1_000, () => { counted += 1; }, () => now);
    // Landed as the card slid in: opens nothing (the partner's SDK never hears it), counts nothing.
    const slip = click(true);
    expect(slip.prevented && slip.stopped).toBe(true);
    expect(counted).toBe(0);
    now += CARD_CLICK_GUARD_MS;
    // A script's click is not counted; a person's is, once.
    expect(click(false).prevented).toBe(false);
    expect(counted).toBe(0);
    click(true);
    click(true);
    expect(counted).toBe(1);
    stop();
    click(true);
    expect(counted).toBe(1);
  });

  it("makes a fresh card id of a known shape", () => {
    const id = newCardId((bytes) => bytes.fill(7));
    expect(id).toMatch(/^card_[a-z0-9]{16}$/);
  });

  it("reports a click as a count, keepalive, to this site", async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    reportNetworkClick("card_0123456789abcdef", "imprezia", "banner", (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response("{}"); }) as unknown as typeof fetch, "https://adcode.example");
    expect(sent[0]!.url).toBe("https://adcode.example/v1/sponsored/clicks");
    expect(JSON.parse(String(sent[0]!.init.body))).toEqual({ cardId: "card_0123456789abcdef", network: "imprezia", layout: "banner" });
    expect(sent[0]!.init.keepalive).toBe(true);
  });
});

describe("the admin's clicks", () => {
  const imprezia: AdNetworkView = { ...newAdNetwork("imprezia"), id: "imprezia", name: "Imprezia", enabled: true, priority: 10, imprezia: { kind: "chat", id: "" }, keyConfigured: true, readiness: "ready", keyMode: "live", mix: { share: 70, places: ["banner", "reply"] } };

  it("shows clicks and click-through beside cards seen", () => {
    const html = renderToStaticMarkup(<NetworkMixPanel networks={[imprezia]} shown={{ imprezia: { last1d: 40, last7d: 400 } }} clicked={{ imprezia: { last1d: 1, last7d: 6 } }} request={async () => ({}) as never} onSaved={() => undefined} />);
    expect(html).toContain("Clicks, 7 days");
    expect(html).toContain("1.5% click-through");
  });

  it("says ADtention is in test mode and why fill is low", () => {
    const html = renderToStaticMarkup(<SponsorLinesPanel adtention={{ live: false, configured: false, subjectIsolation: false }} shown={{}} clicked={{}} />);
    expect(html).toContain("Test mode");
    expect(html).toContain("ADtention is never called");
    expect(html).toContain("shares one 15-second window");
  });
});
