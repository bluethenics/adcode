import { describe, it, expect, beforeEach } from "vite-plus/test";
import { createAdService, type AdService, type AdServiceDeps } from "../src/adService.ts";
import { createReceiptQueue } from "../src/receiptQueue.ts";
import { createAdRenderer } from "../src/renderer.ts";
import { MIN_DWELL_MS, PRESETS, SETTLE_MS, micros, type Creative } from "../src/types.ts";
import {
  FakeClock,
  FakeFileStore,
  FakeIdeSignals,
  FakeNotificationSink,
  FakeTokenProvider,
} from "./fakes.ts";

const creative: Creative = {
  creativeId: "cr-1",
  advertiser: "Sentry",
  headline: "catch errors before users",
  body: null,
  clickUrl: "https://sentry.io/",
  logoLight: "https://cdn.adcode.test/light.png",
  logoDark: "https://cdn.adcode.test/dark.png",
  ttlMs: 600_000,
};

function stubClient(overrides: Partial<AdServiceDeps["client"]> = {}): AdServiceDeps["client"] {
  return {
    serve: async () => ({ ok: true, value: [creative] }),
    postReceipts: async (receipts) => ({ ok: true, value: receipts.map((r) => r.receiptId) }),
    balance: async () => ({
      ok: true,
      value: { availableMicros: micros(1_500n), lifetimeMicros: micros(1_500n) },
    }),
    config: async () => ({
      ok: true,
      value: {
        killSwitch: false,
        caps: {},
        projections: {
          off: micros(0n),
          light: micros(40_000n),
          standard: micros(90_000n),
          max: micros(210_000n),
        },
      },
    }),
    ...overrides,
  };
}

let clock: FakeClock;
let sink: FakeNotificationSink;
let ide: FakeIdeSignals;
let store: FakeFileStore;

function build(overrides: Partial<AdServiceDeps> = {}): AdService {
  const queue = createReceiptQueue({ store });
  const renderer = createAdRenderer({
    sink,
    clock,
    onReceipt: (r) => void queue.enqueue(r),
  });

  return createAdService({
    clock,
    ide,
    queue,
    renderer,
    client: stubClient(),
    tokens: new FakeTokenProvider(),
    assets: { get: async () => ({ ok: true, value: new Uint8Array([1]) }), has: async () => true },
    settings: { adsEnabled: true, preset: "standard" },
    ...overrides,
  });
}

beforeEach(() => {
  clock = new FakeClock();
  sink = new FakeNotificationSink();
  ide = new FakeIdeSignals();
  store = new FakeFileStore();
});

describe("failure containment", () => {
  // Brief §9, the governing rule: "the ad client may fail in any way. The worst
  // permitted outcome is that the user sees no ad." Nothing below may throw.

  it("contains a client that throws on every call", async () => {
    const exploding = stubClient({
      serve: async () => {
        throw new Error("boom");
      },
      config: async () => {
        throw new Error("boom");
      },
      balance: async () => {
        throw new Error("boom");
      },
      postReceipts: async () => {
        throw new Error("boom");
      },
    });
    const service = build({ client: exploding });

    await expect(service.start()).resolves.toBeUndefined();
    clock.advance(SETTLE_MS + 1);
    await expect(service.tick()).resolves.toBeUndefined();

    expect(sink.shown).toHaveLength(0);
  });

  it("contains a renderer that throws", async () => {
    const service = build({
      renderer: {
        present: () => {
          throw new Error("render failed");
        },
        onThemeChange: () => {},
        onPainted: () => {},
        onFocusChange: () => {},
        click: () => null,
        dismiss: () => {},
        isShowing: () => false,
      },
    });

    await service.start();
    clock.advance(SETTLE_MS + 1);
    await expect(service.tick()).resolves.toBeUndefined();
  });

  it("contains IDE signals that throw", async () => {
    const hostile = new FakeIdeSignals();
    hostile.windowFocused = () => {
      throw new Error("ipc died");
    };

    const service = build({ ide: hostile });
    await service.start();
    clock.advance(SETTLE_MS + 1);

    await expect(service.tick()).resolves.toBeUndefined();
    expect(sink.shown).toHaveLength(0);
  });

  it("contains a queue that throws", async () => {
    const service = build({
      queue: {
        enqueue: async () => {
          throw new Error("disk full");
        },
        all: async () => {
          throw new Error("disk full");
        },
        ack: async () => {},
        size: async () => 0,
        load: async () => {
          throw new Error("disk full");
        },
      },
    });

    await expect(service.start()).resolves.toBeUndefined();
    await expect(service.tick()).resolves.toBeUndefined();
  });
});

describe("scheduling", () => {
  it("shows nothing during the settle period", async () => {
    const service = build();
    await service.start();

    clock.advance(SETTLE_MS - 1);
    await service.tick();
    expect(sink.shown).toHaveLength(0);

    clock.advance(2);
    await service.tick();
    expect(sink.shown).toHaveLength(1);
  });

  it("respects the minimum interval between impressions", async () => {
    const service = build();
    await service.start();
    clock.advance(SETTLE_MS + 1);

    await service.tick();
    expect(sink.shown).toHaveLength(1);
    service.onPainted();
    clock.advance(MIN_DWELL_MS);
    service.dismiss();

    clock.advance(PRESETS.standard.minIntervalMs - MIN_DWELL_MS - 1);
    await service.tick();
    expect(sink.shown).toHaveLength(1);

    clock.advance(2);
    await service.tick();
    expect(sink.shown).toHaveLength(2);
  });

  it("shows nothing when the window is unfocused", async () => {
    const service = build();
    await service.start();
    clock.advance(SETTLE_MS + 1);

    ide.focused = false;
    await service.tick();

    expect(sink.shown).toHaveLength(0);
    expect(service.lastReason()).toBe("window-unfocused");
  });

  it("shows nothing while a debug session is active", async () => {
    const service = build();
    await service.start();
    clock.advance(SETTLE_MS + 1);

    ide.debugging = true;
    await service.tick();

    expect(service.lastReason()).toBe("debug-active");
  });

  it("shows nothing when ads are switched off in settings", async () => {
    const service = build({ settings: { adsEnabled: false, preset: "standard" } });
    await service.start();
    clock.advance(SETTLE_MS + 1);
    await service.tick();

    expect(service.lastReason()).toBe("ads-disabled");
    expect(sink.shown).toHaveLength(0);
  });
});

describe("remote config", () => {
  it("tightens local caps but never loosens them", async () => {
    const tightening = stubClient({
      config: async () => ({
        ok: true,
        value: {
          killSwitch: false,
          // Hostile: a far looser interval and a much larger cap.
          caps: { minIntervalMs: 1, dailyCap: 9999 },
          projections: {
            off: micros(0n),
            light: micros(1n),
            standard: micros(1n),
            max: micros(1n),
          },
        },
      }),
    });

    const service = build({ client: tightening });
    await service.start();

    expect(service.effectiveCaps().minIntervalMs).toBe(PRESETS.standard.minIntervalMs);
    expect(service.effectiveCaps().dailyCap).toBe(PRESETS.standard.dailyCap);
  });

  it("cannot have the settle period shortened by the server", async () => {
    // The settle period protects the user's first minute. A server able to shorten it
    // could do exactly what §1 forbids: make the IDE more annoying than it ships.
    const meddling = stubClient({
      config: async () => ({
        ok: true,
        value: {
          killSwitch: false,
          // `settleMs` is not part of RemoteConfig at all, so this is the closest a
          // server can get - and it must not help.
          caps: { minIntervalMs: 0, dailyCap: 9999 },
          projections: {
            off: micros(0n),
            light: micros(1n),
            standard: micros(1n),
            max: micros(1n),
          },
        },
      }),
    });

    const service = build({ client: meddling });
    await service.start();

    clock.advance(SETTLE_MS - 1);
    await service.tick();

    expect(service.lastReason()).toBe("settling");
    expect(sink.shown).toHaveLength(0);
  });

  it("honours the remote kill switch", async () => {
    const killed = stubClient({
      config: async () => ({
        ok: true,
        value: {
          killSwitch: true,
          caps: {},
          projections: {
            off: micros(0n),
            light: micros(1n),
            standard: micros(1n),
            max: micros(1n),
          },
        },
      }),
    });

    const service = build({ client: killed });
    await service.start();
    clock.advance(SETTLE_MS + 1);
    await service.tick();

    expect(service.lastReason()).toBe("kill-switch");
    expect(sink.shown).toHaveLength(0);
  });
});

describe("receipts", () => {
  it("flushes the queue and acks what the server confirmed", async () => {
    const queue = createReceiptQueue({ store });
    const renderer = createAdRenderer({ sink, clock, onReceipt: (r) => void queue.enqueue(r) });
    const service = build({ queue, renderer });

    await service.start();
    clock.advance(SETTLE_MS + 1);
    await service.tick();

    service.onPainted();
    clock.advance(MIN_DWELL_MS);
    service.dismiss();
    expect(await queue.size()).toBe(1);

    await service.flushReceipts();
    expect(await queue.size()).toBe(0);
  });

  it("keeps receipts queued when the flush fails", async () => {
    const queue = createReceiptQueue({ store });
    const renderer = createAdRenderer({ sink, clock, onReceipt: (r) => void queue.enqueue(r) });
    const service = build({
      queue,
      renderer,
      client: stubClient({
        postReceipts: async () => ({ ok: false, error: { kind: "network", detail: "offline" } }),
      }),
    });

    await service.start();
    clock.advance(SETTLE_MS + 1);
    await service.tick();
    service.onPainted();
    clock.advance(MIN_DWELL_MS);
    service.dismiss();

    await service.flushReceipts();
    expect(await queue.size()).toBe(1);
  });

  it("refreshes the server balance after receipts are acknowledged", async () => {
    let available = 0n;
    const queue = createReceiptQueue({ store });
    const renderer = createAdRenderer({ sink, clock, onReceipt: (r) => void queue.enqueue(r) });
    const service = build({
      queue,
      renderer,
      client: stubClient({
        postReceipts: async (receipts) => {
          available = 1_500n;
          return { ok: true, value: receipts.map((receipt) => receipt.receiptId) };
        },
        balance: async () => ({
          ok: true,
          value: { availableMicros: micros(available), lifetimeMicros: micros(available) },
        }),
      }),
    });

    await service.start();
    expect(service.balance()?.availableMicros).toBe(micros(0n));

    clock.advance(SETTLE_MS + 1);
    await service.tick();
    service.onPainted();
    clock.advance(MIN_DWELL_MS);
    service.dismiss();
    await service.flushReceipts();

    expect(service.balance()?.availableMicros).toBe(micros(1_500n));
  });
});

describe("prefetch", () => {
  it("sends only distinct allowed categories and falls back to general cards without a match", async () => {
    const requests: string[][] = [];
    const service = build({
      client: stubClient({
        serve: async ({ tags }) => {
          requests.push([...tags]);
          return { ok: true, value: [] };
        },
      }),
    });
    await service.start();
    clock.advance(SETTLE_MS + 1);
    ide.tags = ["platform:web", "platform:web", "lang:typescript"];
    // Simulate unexpected data from the host boundary.
    Object.assign(ide.tags, { 3: "private-project/secret.env", 4: "geo:XX" });
    await service.tick();
    service.resetProject();
    ide.tags = [];
    await service.tick();
    expect(requests).toEqual([["platform:web", "lang:typescript"], []]);
  });

  it.each(["tags", "request", "logo"])(
    "discards a previous project while awaiting %s",
    async (stage) => {
      const entered = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();
      const pause = async (at: string) => {
        if (at === stage) {
          entered.resolve();
          await resume.promise;
        }
      };
      const requests: string[][] = [];
      ide.tags = ["platform:web"];
      ide.projectTags = async () => {
        const tags = ide.tags;
        await pause("tags");
        return tags;
      };
      const service = build({
        client: stubClient({
          serve: async ({ tags }) => {
            requests.push([...tags]);
            await pause("request");
            return { ok: true, value: [creative] };
          },
        }),
        assets: {
          get: async () => {
            await pause("logo");
            return { ok: true, value: new Uint8Array([1]) };
          },
          has: async () => true,
        },
      });
      await service.start();
      clock.advance(SETTLE_MS + 1);
      const pending = service.tick();
      await entered.promise;
      service.resetProject();
      ide.tags = ["platform:mobile"];
      resume.resolve();
      await pending;
      expect(sink.shown).toHaveLength(0);
      await service.tick();
      expect(requests).toEqual(
        stage === "tags" ? [["platform:mobile"]] : [["platform:web"], ["platform:mobile"]],
      );
      expect(sink.shown).toHaveLength(1);
    },
  );

  it("fetches just-in-time only when a slot is eligible to show", async () => {
    const counts: number[] = [];
    const service = build({
      client: stubClient({
        serve: async (request) => {
          counts.push(request.count);
          return { ok: true, value: [creative] };
        },
      }),
    });

    await service.start();
    expect(counts).toEqual([]);

    // Still inside the settle window: no fetch wasted.
    await service.tick();
    expect(counts).toEqual([]);

    // Settle complete: fetches once and presents.
    clock.advance(SETTLE_MS + 1);
    await service.tick();
    expect(sink.shown).toHaveLength(1);
    expect(counts).toEqual([1]);

    // Still showing / inside min-interval: no premature refetch.
    await service.tick();
    service.dismiss();
    await service.tick();
    expect(sink.shown).toHaveLength(1);
    expect(counts).toEqual([1]);
  });

  it("does not call serve on every tick once it holds inventory", async () => {
    let serveCalls = 0;
    const counting = stubClient({
      serve: async () => {
        serveCalls += 1;
        return { ok: true, value: [creative, { ...creative, creativeId: "cr-2" }] };
      },
    });

    const service = build({ client: counting });
    await service.start();
    clock.advance(SETTLE_MS + 1);

    await service.tick();
    service.dismiss();
    clock.advance(PRESETS.standard.minIntervalMs + 1);
    await service.tick();

    expect(serveCalls).toBe(1);
    expect(sink.shown).toHaveLength(2);
  });

  it("asks the server again after cached creatives expire", async () => {
    let serveCalls = 0;
    const shortLived = { ...creative, ttlMs: 1_000 };
    const counting = stubClient({
      serve: async () => {
        serveCalls += 1;
        return { ok: true, value: [shortLived, { ...shortLived, creativeId: "cr-2" }] };
      },
    });
    const service = build({ client: counting });

    await service.start();
    clock.advance(SETTLE_MS + 1);
    await service.tick();
    expect(serveCalls).toBe(1);

    service.dismiss();
    clock.advance(PRESETS.standard.minIntervalMs + 1);
    await service.tick();

    expect(serveCalls).toBe(2);
  });

  it("skips serve while the window is unfocused and keeps a mid-fetch creative cached if focus drops", async () => {
    let serveCalls = 0;
    const service = build({
      client: stubClient({
        serve: async () => {
          serveCalls += 1;
          // User alt-tabs away while the first serve is in flight.
          if (serveCalls === 1) ide.focused = false;
          return { ok: true, value: [creative] };
        },
      }),
    });

    await service.start();
    clock.advance(SETTLE_MS + 1);
    ide.focused = false;
    await service.tick();
    expect(serveCalls).toBe(0);

    // Focus returns, serve runs, focus drops before response completes -> cached, not shown.
    ide.focused = true;
    await service.tick();
    expect(serveCalls).toBe(1);
    expect(sink.shown).toHaveLength(0);
    expect(service.lastReason()).toBe("window-unfocused");

    // Focus returns again -> shows the cached creative with zero extra serve call.
    ide.focused = true;
    await service.tick();
    expect(serveCalls).toBe(1);
    expect(sink.shown).toHaveLength(1);
  });

  it("reports nextSlotAt at settle end during launch so the first card does not wait a full tick", async () => {
    const launchedAt = clock.now();
    const service = build();
    await service.start();

    expect(service.nextSlotAt()).toBe(launchedAt + SETTLE_MS);
    clock.advance(SETTLE_MS + 1);
    expect(service.nextSlotAt()).toBe(clock.now());
  });
});

describe("a partner fills an empty slot", () => {
  const empty = stubClient({ serve: async () => ({ ok: true, value: [] }) });
  async function ready(
    fallback: AdServiceDeps["fallback"],
    overrides: Partial<AdServiceDeps> = {},
  ): Promise<AdService> {
    const service = build({
      client: empty,
      ...(fallback === undefined ? {} : { fallback }),
      ...overrides,
    });
    await service.start();
    clock.advance(SETTLE_MS + 1);
    return service;
  }

  it("is asked only when inventory is the one thing missing, and the slot counts", async () => {
    const asked: string[] = [];
    const service = await ready({
      present: (theme) => {
        asked.push(theme);
        return true;
      },
    });
    await service.tick();
    expect(asked).toEqual(["dark"]);
    expect(sink.shown).toHaveLength(0);
    expect(service.lastReason()).toBeNull();
    // It used the slot: the minimum gap applies to the next tick, as after any ad.
    await service.tick();
    expect(asked).toHaveLength(1);
    expect(service.lastReason()).toBe("min-interval");
  });

  it("hands the slot back when the partner had nothing to show", async () => {
    let calls = 0;
    const service = await ready({
      present: () => {
        calls++;
        return true;
      },
    });
    await service.tick();
    service.fallbackUnfilled();
    await service.tick();
    expect(calls).toBe(2);
  });

  it("says the next slot opens exactly one minimum gap after the last card, and now when it gave one back", async () => {
    const service = await ready({ present: () => true });
    expect(service.nextSlotAt()).toBe(clock.now());
    const shownAt = clock.now();
    await service.tick();
    expect(service.nextSlotAt()).toBe(shownAt + service.effectiveCaps().minIntervalMs);
    service.fallbackUnfilled();
    expect(service.nextSlotAt()).toBe(clock.now());
  });

  it("leaves the slot empty and uncounted when the partner declines", async () => {
    const service = await ready({ present: () => false });
    await service.tick();
    expect(service.lastReason()).toBe("no-creative");
  });

  it("never outranks a direct creative or the person's own settings", async () => {
    let calls = 0;
    const present = (): boolean => {
      calls++;
      return true;
    };
    const direct = build({ fallback: { present } });
    await direct.start();
    clock.advance(SETTLE_MS + 1);
    await direct.tick();
    expect(sink.shown).toHaveLength(1);

    const off = await ready({ present }, { settings: { adsEnabled: false, preset: "standard" } });
    await off.tick();
    expect(off.lastReason()).toBe("ads-disabled");
    expect(calls).toBe(0);
  });

  it("contains a partner that throws", async () => {
    const service = await ready({
      present: () => {
        throw new Error("frame failed");
      },
    });
    await expect(service.tick()).resolves.toBeUndefined();
    expect(service.lastReason()).toBe("no-creative");
  });
});
