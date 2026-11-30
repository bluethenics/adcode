import { afterEach, describe, expect, it, vi } from "vitest";
import { adtentionCategory, createAdtentionLines, readAdtentionLine, reportAdtentionClick, requestAdtentionLine } from "../src/main/adtentionAds.ts";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the category ADtention is told", () => {
  it("comes from the words when they say enough, else from the project's files, else general", () => {
    expect(adtentionCategory("set up docker and a ci/cd pipeline with kubernetes and terraform", [])).toBe("devops");
    expect(adtentionCategory("fix this", ["foundry.toml", "package.json"])).toBe("web3");
    expect(adtentionCategory("fix this", [])).toBe("general");
  });
});

describe("asking ADCode's server for a line", () => {
  const LINE = { line: { text: "Acme CI  -  ship on green", clickUrl: "https://api.adtention.ai/v1/click/imp_1234", impressionId: "imp_1234", test: false } };

  it("sends only the surface and the category, with the account's token", async () => {
    const sent: { url: string; init: RequestInit }[] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => { sent.push({ url, init }); return new Response(JSON.stringify(LINE)); }) as unknown as typeof fetch;
    const line = await requestAdtentionLine({ apiBaseUrl: () => "https://api.example/v1", token: async () => "tok", fetch: fetchImpl, surface: "desktop" }, "devops");
    expect(line).toEqual({ text: "Acme CI - ship on green", clickUrl: LINE.line.clickUrl, impressionId: "imp_1234", test: false });
    expect(sent[0]!.url).toBe("https://api.example/v1/adtention/line");
    expect(JSON.parse(String(sent[0]!.init.body))).toEqual({ surface: "desktop", category: "devops" });
    expect((sent[0]!.init.headers as Record<string, string>)["authorization"]).toBe("Bearer tok");
  });

  it("asks nothing without an account, and never throws", async () => {
    let called = false;
    const fetchImpl = (async () => { called = true; throw new Error("down"); }) as unknown as typeof fetch;
    expect(await requestAdtentionLine({ apiBaseUrl: () => "x", token: async () => null, fetch: fetchImpl, surface: "web" }, "general")).toBeNull();
    expect(called).toBe(false);
    expect(await requestAdtentionLine({ apiBaseUrl: () => "x", token: async () => "t", fetch: fetchImpl, surface: "web" }, "general")).toBeNull();
  });

  it("refuses a link that is not https and an id of an odd shape", () => {
    expect(readAdtentionLine({ line: { ...LINE.line, clickUrl: "file:///c:/x" } })?.clickUrl).toBeNull();
    expect(readAdtentionLine({ line: { ...LINE.line, impressionId: "../../x" } })).toBeNull();
    expect(readAdtentionLine({ line: null })).toBeNull();
  });

  it("reports a click as a count, with the line's id and nothing else", async () => {
    const sent: unknown[] = [];
    const fetchImpl = (async (_url: string, init: RequestInit) => { sent.push(JSON.parse(String(init.body))); return new Response("{}"); }) as unknown as typeof fetch;
    await reportAdtentionClick({ apiBaseUrl: () => "https://api.example/v1", fetch: fetchImpl }, "imp_1234");
    expect(sent).toEqual([{ cardId: "imp_1234", network: "adtention", layout: "working" }]);
  });
});

describe("one line per message, and only links ADtention served", () => {
  it("hands a message over once, and forgets one nobody asked about in time", () => {
    let now = 0;
    const lines = createAdtentionLines(() => now);
    lines.noteMessage("chat-1", "how do I deploy?", "/repo");
    expect(lines.take("chat-1")).toEqual({ text: "how do I deploy?", root: "/repo" });
    expect(lines.take("chat-1")).toBeNull();
    lines.noteMessage("chat-1", "and now?", null);
    now = 200_000;
    expect(lines.take("chat-1")).toBeNull();
  });

  it("keeps the link in main: the window sees whether a line opens, never where", () => {
    const lines = createAdtentionLines();
    const view = lines.remember({ text: "Acme", clickUrl: "https://api.adtention.ai/v1/click/imp_1", impressionId: "imp_1", test: false });
    expect(view).toEqual({ text: "Acme", impressionId: "imp_1", test: false, opens: true });
    expect(lines.linkFor("imp_1")).toBe("https://api.adtention.ai/v1/click/imp_1");
    expect(lines.linkFor("imp_made_up")).toBeNull();
    // A test line opens nothing.
    expect(lines.remember({ text: "test", clickUrl: "https://x.example", impressionId: "imp_test", test: true }).opens).toBe(false);
    expect(lines.linkFor("imp_test")).toBeNull();
  });
});

describe("the line in the working row", () => {
  class FakeElement {
    readonly dataset: Record<string, string> = {};
    readonly children: FakeElement[] = [];
    readonly listeners: Record<string, (event: { isTrusted: boolean }) => void> = {};
    hidden = false;
    className = "";
    textContent = "";
    title = "";
    type = "";
    setAttribute(): void {}
    addEventListener(type: string, listener: (event: { isTrusted: boolean }) => void): void { this.listeners[type] = listener; }
    append(...children: FakeElement[]): void { this.children.push(...children); }
    replaceChildren(...children: FakeElement[]): void { this.children.splice(0, this.children.length, ...children); }
  }
  const LINE = { text: "Acme CI", impressionId: "imp_1", test: false, opens: true };

  async function stage(overrides: { working?: () => string | null; yielding?: () => boolean } = {}) {
    vi.useFakeTimers();
    vi.stubGlobal("document", { createElement: () => new FakeElement(), visibilityState: "visible" });
    const { createAdtentionLine } = await import("../src/renderer/ai/adtentionLine.ts");
    const { adFloor } = await import("../src/renderer/ai/sponsoredReply.ts");
    adFloor.gravity = false;
    adFloor.toast = false;
    let at = 0;
    const asked: string[] = [];
    const opened: string[] = [];
    const line = createAdtentionLine({
      fetchLine: async (sessionId) => { asked.push(sessionId); return LINE; },
      open: (id) => opened.push(id),
      workingFor: overrides.working ?? (() => "chat-1"),
      yielding: overrides.yielding ?? (() => false),
      now: () => at,
    });
    return { line, element: line.element as unknown as FakeElement, asked, opened, adFloor, advance: (ms: number) => { at += ms; }, };
  }

  it("asks after a moment, shows a labelled line, and opens only on a real click after it settled", async () => {
    const { line, element, asked, opened, adFloor, advance } = await stage();
    line.ask("chat-1");
    expect(asked).toEqual([]);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(asked).toEqual(["chat-1"]);
    expect(element.hidden).toBe(false);
    expect(element.children.map((child) => child.textContent)).toEqual(["Sponsored", "Acme CI", "Open ↗"]);
    expect(adFloor.adtention).toBe(true);
    const open = element.children[2]!.listeners["click"]!;
    open({ isTrusted: true });
    expect(opened).toEqual([]);
    advance(1_000);
    open({ isTrusted: false });
    expect(opened).toEqual([]);
    open({ isTrusted: true });
    expect(opened).toEqual(["imp_1"]);
    line.clear();
    expect(element.hidden).toBe(true);
    expect(adFloor.adtention).toBe(false);
  });

  it("asks nothing beside Gravity's card, while a direct card has the strip, or once the turn is over", async () => {
    let working: string | null = "chat-1";
    const { line, asked, adFloor } = await stage({ working: () => working });
    adFloor.gravity = true;
    line.ask("chat-1");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(asked).toEqual([]);
    adFloor.gravity = false;
    working = null;
    line.ask("chat-1");
    await vi.advanceTimersByTimeAsync(2_000);
    expect(asked).toEqual([]);
    working = "chat-1";
    line.ask("chat-1");
    line.clear();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(asked).toEqual([]);
  });
});

describe("the strip lets a card be read", () => {
  it("waits for the card on show to have its time before asking for the next", async () => {
    vi.useFakeTimers();
    const listeners: Array<(event: MessageEvent) => void> = [];
    const frames: { contentWindow: object; style: Record<string, string>; dataset: Record<string, string>; removed: boolean }[] = [];
    class FakeElement {
      readonly dataset: Record<string, string> = {};
      readonly style: Record<string, string> & { setProperty(): void } = { setProperty: () => undefined } as never;
      readonly contentWindow = {};
      hidden = false; className = ""; title = ""; src = ""; referrerPolicy = ""; loading = ""; removed = false;
      parentElement: FakeElement | null = null;
      setAttribute(): void {}
      addEventListener(): void {}
      append(child: FakeElement): void { child.parentElement = this; }
      remove(): void { this.removed = true; this.parentElement = null; }
      get isConnected(): boolean { return this.parentElement !== null; }
    }
    vi.stubGlobal("document", { createElement: () => { const element = new FakeElement(); frames.push(element as never); return element; }, visibilityState: "visible", addEventListener: () => undefined, removeEventListener: () => undefined });
    vi.stubGlobal("window", { addEventListener: (_type: string, listener: (event: MessageEvent) => void) => listeners.push(listener), removeEventListener: () => undefined });
    let now = 0;
    const { createSponsorStrip, MIN_CARD_MS } = await import("../src/renderer/ai/sponsoredReply.ts");
    const strip = createSponsorStrip("https://adcode.example", () => now);
    const arrive = (frame: { contentWindow: object }): void => {
      for (const listener of [...listeners]) listener({ source: frame.contentWindow, origin: "https://adcode.example", data: { type: "adcode-sponsored-size", height: 64 } } as unknown as MessageEvent);
    };
    const exchange = (turn: number) => ({ request: `q${turn}`, response: "a", sessionId: "s", theme: "dark" as const, layout: "banner" as const, turn });
    strip.show(exchange(1));
    const first = frames.at(-1)!;
    arrive(first);
    expect(first.dataset["state"]).toBe("in");
    const made = frames.length;
    // A reply five seconds later: its card is not asked for yet.
    now = 5_000;
    strip.show(exchange(2));
    expect(frames.length).toBe(made);
    // Once the first card has had its time, the newest reply's card is asked for.
    now = MIN_CARD_MS;
    await vi.advanceTimersByTimeAsync(MIN_CARD_MS);
    expect(frames.length).toBe(made + 1);
  });

  it("takes a click in the first moments after an ad appears as a slip", async () => {
    const { clickTooSoon, CLICK_GUARD_MS } = await import("../src/renderer/ai/sponsoredReply.ts");
    expect(clickTooSoon(1_000, 1_000 + CLICK_GUARD_MS - 1)).toBe(true);
    expect(clickTooSoon(1_000, 1_000 + CLICK_GUARD_MS)).toBe(false);
  });
});
