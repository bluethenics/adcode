import { describe, expect, it, vi } from "vitest";
import { gravityMessages, gravityOs, gravitySessionId, requestGravityAd, type GravityClientDeps } from "../src/main/gravityAds.ts";
import { gravityCards, sponsoredMessage } from "../src/renderer/ai/sponsoredReply.ts";

const AD = { adText: "Ship faster with Acme CI", clickUrl: "https://api.trygravity.ai/track/click?x=1", impUrl: "https://api.trygravity.ai/ack?x=1" };

function deps(over: Partial<GravityClientDeps> = {}, answer: unknown = { ads: [AD] }): GravityClientDeps & { calls: { url: string; init: RequestInit }[] } {
  const calls: { url: string; init: RequestInit }[] = [];
  return {
    calls,
    apiBaseUrl: () => "https://adcode.example/v1",
    token: async () => "token-1",
    fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); return new Response(JSON.stringify(answer), { status: 200 }); }) as unknown as typeof fetch,
    enabled: () => true,
    surface: "desktop",
    os: "windows",
    ...over,
  };
}

describe("asking ADCode's server for Gravity's card", () => {
  it("sends the surface, a one-way conversation code and the last two messages", async () => {
    const client = deps();
    expect(await requestGravityAd(client, "chat-42", "Here is the fix.", "How do I set up CI?")).toEqual(AD);
    expect(client.calls).toHaveLength(1);
    const { url, init } = client.calls[0]!;
    expect(url).toBe("https://adcode.example/v1/gravity/ads");
    expect((init.headers as Record<string, string>)["authorization"]).toBe("Bearer token-1");
    const body = JSON.parse(String(init.body));
    expect(body).toEqual({ surface: "desktop", sessionId: gravitySessionId("chat-42"), os: "windows", messages: [{ role: "assistant", content: "Here is the fix." }, { role: "user", content: "How do I set up CI?" }] });
    expect(body.sessionId).not.toContain("chat-42");
  });

  it("asks nothing when sponsored cards are off, there is no account, or nothing was typed", async () => {
    for (const client of [deps({ enabled: () => false }), deps({ token: async () => null })]) {
      expect(await requestGravityAd(client, "chat-1", null, "hello")).toBeNull();
      expect(client.calls).toHaveLength(0);
    }
    const blank = deps();
    expect(await requestGravityAd(blank, "chat-1", null, "   ")).toBeNull();
    expect(blank.calls).toHaveLength(0);
  });

  it("is no card, never an error, when anything goes wrong", async () => {
    expect(await requestGravityAd(deps({ fetch: (async () => { throw new Error("offline"); }) as unknown as typeof fetch }), "c", null, "q")).toBeNull();
    expect(await requestGravityAd(deps({}, { ads: [] }), "c", null, "q")).toBeNull();
    expect(await requestGravityAd(deps({}, { ads: [{ ...AD, clickUrl: "javascript:alert(1)" }] }), "c", null, "q")).toBeNull();
    expect(await requestGravityAd(deps({ fetch: (async () => new Response("no", { status: 500 })) as unknown as typeof fetch }), "c", null, "q")).toBeNull();
  });

  it("names the operating system as Gravity does and keeps a first message alone", () => {
    expect([gravityOs("win32"), gravityOs("darwin"), gravityOs("linux"), gravityOs("freebsd")]).toEqual(["windows", "macos", "linux", "other"]);
    expect(gravityMessages(null, " hi ")).toEqual([{ role: "user", content: "hi" }]);
    expect(gravitySessionId("a")).toBe(gravitySessionId("a"));
    expect(gravitySessionId("a")).not.toBe(gravitySessionId("b"));
  });
});

describe("Gravity's card in the chat", () => {
  it("is handed to the sponsored page with the exchange", () => {
    const message = sponsoredMessage({ request: "q", response: "a", sessionId: "s", theme: "dark", layout: "banner", gravityAd: AD });
    expect(message?.gravityAd).toEqual(AD);
    expect(sponsoredMessage({ request: "q", response: "a", sessionId: "s", theme: "dark" })).not.toHaveProperty("gravityAd");
  });

  it("is taken once, at once when it is here", async () => {
    const cards = gravityCards();
    cards.asked("chat-1");
    cards.settle("chat-1", AD);
    expect(await cards.take("chat-1")).toEqual(AD);
    // A "continue" turn of the same message never shows it again.
    expect(await cards.take("chat-1")).toBeNull();
    // Nothing asked: nothing to wait for.
    expect(await cards.take("chat-2")).toBeNull();
  });

  it("waits a little for a card still on its way, then gives up", async () => {
    vi.useFakeTimers();
    try {
      const cards = gravityCards(1_000);
      cards.asked("late");
      const coming = cards.take("late");
      cards.settle("late", AD);
      expect(await coming).toEqual(AD);

      cards.asked("never");
      const waiting = cards.take("never");
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await waiting).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops the last message's card when a new message is sent", async () => {
    const cards = gravityCards();
    cards.asked("chat-1");
    cards.settle("chat-1", AD);
    cards.asked("chat-1");
    cards.settle("chat-1", null);
    expect(await cards.take("chat-1")).toBeNull();
  });
});
