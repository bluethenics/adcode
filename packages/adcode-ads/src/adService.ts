/**
 * Startup, the tick, and the IDE adapters. Thin, by design (brief §8).
 *
 * This is the only file that holds real collaborators, and therefore the only file that
 * can let one of their failures escape. §9's governing rule: "the ad client may fail in
 * any way. The worst permitted outcome is that the user sees no ad. No ad-side failure
 * may ever degrade editing, startup, or the terminal."
 *
 * So every public method is wrapped in `contain`, and every read of an IDE signal is
 * defended. A thrown exception from any collaborator costs an ad, never a keystroke.
 */
import { decide, tightenCaps } from "./scheduler.ts";
import {
  DEFAULT_PRESET,
  PREFETCH_TARGET,
  PRESETS,
  SETTLE_MS,
  type AssetError,
  type Balance,
  type ClientError,
  type Clock,
  type Creative,
  type FrequencyCaps,
  type FrequencyPreset,
  type IdeSignals,
  type Receipt,
  type RemoteConfig,
  type Result,
  type ServeRequest,
  type SuppressReason,
  type ThemeKind,
  type TokenProvider,
} from "./types.ts";
import { MAX_TAGS, TAG_VOCABULARY } from "./types.ts";
import type { ReceiptQueue } from "./receiptQueue.ts";
import type { AdRenderer } from "./renderer.ts";

export interface AdServiceSettings {
  readonly adsEnabled: boolean;
  readonly preset: FrequencyPreset;
  /**
   * Launch grace period, defaulting to §1's 60s.
   *
   * Local only, and deliberately not part of `RemoteConfig`: the settle period exists to
   * protect the user's first minute, so a server that could shorten it would be able to
   * do the one thing §1 says a compromised server must never do - make the IDE more
   * annoying than it ships. Overridden only by tests and by development runs.
   */
  readonly settleMs?: number;
}

export interface AdServiceDeps {
  readonly clock: Clock;
  readonly ide: IdeSignals;
  readonly queue: ReceiptQueue;
  readonly renderer: AdRenderer;
  readonly tokens: TokenProvider;
  readonly settings: AdServiceSettings;
  readonly client: {
    serve(request: ServeRequest): Promise<Result<Creative[], ClientError>>;
    postReceipts(receipts: readonly Receipt[]): Promise<Result<string[], ClientError>>;
    balance(): Promise<Result<Balance, ClientError>>;
    config(): Promise<Result<RemoteConfig, ClientError>>;
  };
  readonly assets: {
    get(url: string): Promise<Result<Uint8Array, AssetError>>;
    has(url: string): Promise<boolean>;
  };
  /**
   * An ad partner that may fill a slot no direct creative could.
   *
   * Asked only when every rule above inventory said yes - the person's settings, focus,
   * debugging, the daily cap and the minimum gap - so a partner card interrupts exactly as
   * often as one of ours would, and counts against the same cap. Returns whether it took the
   * slot; `false` (switched off, no window) leaves the slot empty and uncounted.
   */
  readonly fallback?: { present(theme: ThemeKind): boolean };
}

export interface AdService {
  start(): Promise<void>;
  tick(): Promise<void>;
  resetProject(): void;
  flushReceipts(): Promise<void>;
  /** Ask the server for the balance now - after a credit that did not come from a receipt. */
  refreshBalance(): Promise<void>;
  stop(): void;
  onPainted(): void;
  onFocusChange(focused: boolean): void;
  onThemeChange(theme: ThemeKind): void;
  dismiss(): void;
  click(): string | null;
  /**
   * The partner took a slot and then had nothing to show. The slot is handed back, so an
   * empty answer never uses up the day's cap or starts the minimum gap.
   */
  fallbackUnfilled(): void;
  /**
   * When the next card may show by the frequency alone: the last card's time plus the
   * minimum gap, or now when nothing has shown yet. The app wakes its tick then, so cards
   * follow each other at exactly the chosen frequency rather than up to a tick late. It says
   * nothing about the other rules - focus, debugging, the daily cap - which the tick checks.
   */
  nextSlotAt(): number;
  /** Why the last tick did not show. `null` if it did. */
  lastReason(): SuppressReason | null;
  effectiveCaps(): FrequencyCaps;
  balance(): Balance | null;
  config(): RemoteConfig | null;
}

const DAY_MS = 86_400_000;

/** Run something whose failure must never reach the caller. */
async function contain(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch {
    // Deliberately swallowed. See §9: an ad-side failure costs an ad, nothing else.
  }
}

/** Read an IDE signal that may be a dead IPC channel. */
function signal<T>(read: () => T, fallback: T): T {
  try {
    return read();
  } catch {
    return fallback;
  }
}

export function createAdService(deps: AdServiceDeps): AdService {
  const launchedAt = deps.clock.now();

  let remote: RemoteConfig | null = null;
  let cachedBalance: Balance | null = null;
  let inventory: Creative[] = [];
  let inventoryFetchedAt: number | null = null;
  let impressions: number[] = [];
  /** When the partner last took a slot, so an empty answer can give exactly that one back. */
  let fallbackAt: number | null = null;
  let lastReason: SuppressReason | null = null;
  let stopped = false;
  let ticking = false;
  let projectRevision = 0;
  let flushing: Promise<void> | null = null;

  function localCaps(): FrequencyCaps {
    return PRESETS[deps.settings.preset] ?? PRESETS[DEFAULT_PRESET];
  }

  function effectiveCaps(): FrequencyCaps {
    // §1: remote config may only tighten. `tightenCaps` discards anything hostile, so
    // a compromised server cannot widen these however it answers.
    return remote === null ? localCaps() : tightenCaps(localCaps(), remote.caps);
  }

  function impressionsToday(now: number): number {
    const today = Math.floor(now / DAY_MS);
    return impressions.filter((t) => Math.floor(t / DAY_MS) === today).length;
  }

  async function refreshConfig(): Promise<void> {
    const result = await deps.client.config();
    if (result.ok) remote = result.value;
  }

  async function refreshBalance(): Promise<void> {
    const result = await deps.client.balance();
    if (result.ok) cachedBalance = result.value;
  }

  function pruneInventory(now: number): void {
    const fetchedAt = inventoryFetchedAt;
    if (fetchedAt === null) return;
    inventory = inventory.filter((creative) => now - fetchedAt < creative.ttlMs);
    if (inventory.length === 0) inventoryFetchedAt = null;
  }

  function decideNow(now: number, creativeAvailable: boolean) {
    return decide({
      now,
      adsEnabled: deps.settings.adsEnabled,
      killSwitch: remote?.killSwitch ?? false,
      preset: deps.settings.preset,
      caps: effectiveCaps(),
      launchedAt,
      settleMs: deps.settings.settleMs ?? SETTLE_MS,
      windowFocused: signal(() => deps.ide.windowFocused(), false),
      debugActive: signal(() => deps.ide.debugActive(), true),
      doNotDisturb: signal(() => deps.ide.doNotDisturb(), true),
      newcomer: signal(() => deps.ide.newcomer?.() ?? false, false),
      impressionsToday: impressionsToday(now),
      lastImpressionAt: impressions.at(-1) ?? null,
      creativeAvailable,
      // The card about to be shown is the one at the front of the queue, and it is
      // the only one whose test flag can matter to this decision.
      testCardWaiting: inventory[0]?.test === true,
    });
  }

  async function prefetch(): Promise<void> {
    const now = deps.clock.now();
    pruneInventory(now);
    if (inventory.length > 0) return;

    const revision = projectRevision;
    const found = await deps.ide.projectTags().catch(() => []);
    if (revision !== projectRevision || stopped || !decideNow(deps.clock.now(), true).show) return;
    const tags = [...new Set(found.filter((tag) => TAG_VOCABULARY.includes(tag)))].slice(
      0,
      MAX_TAGS,
    );
    const result = await deps.client.serve({
      tags,
      themeKind: signal(() => deps.ide.themeKind(), "dark"),
      count: PREFETCH_TARGET,
    });

    if (result.ok && revision === projectRevision && !stopped) {
      inventory = [...result.value];
      inventoryFetchedAt = inventory.length > 0 ? deps.clock.now() : null;
    }
  }

  async function flushReceipts(): Promise<void> {
    if (flushing !== null) return flushing;
    flushing = (async () => {
      const pending = await deps.queue.all();
      if (pending.length === 0) return;

      const result = await deps.client.postReceipts(pending);
      if (result.ok) {
        await deps.queue.ack(result.value);
        await refreshBalance();
      }
    })().finally(() => {
      flushing = null;
    });
    return flushing;
  }

  return {
    async start(): Promise<void> {
      await contain(async () => {
        await deps.queue.load();
      });
      // Never on the critical path to first paint (§9): these are awaited here only
      // because `start` is itself called off the startup path.
      // Do not call `prefetch()` here: startup is still inside the settle period and the
      // renderer may not be ready or focused yet, so fetching here burns serves unused.
      await contain(refreshConfig);
      await contain(refreshBalance);
      await contain(flushReceipts);
    },

    resetProject(): void {
      projectRevision++;
      inventory = [];
      inventoryFetchedAt = null;
    },

    async tick(): Promise<void> {
      if (stopped || ticking) return;
      ticking = true;

      try {
        await contain(async () => {
          await contain(flushReceipts);

          if (signal(() => deps.renderer.isShowing(), false)) return;

          const now = deps.clock.now();
          pruneInventory(now);

          // Check slot eligibility before requesting a card so we never fetch creatives
          // during settle, min-interval, daily-cap, or unfocused windows.
          const eligible = decideNow(now, true);
          if (!eligible.show) {
            lastReason = eligible.reason;
            return;
          }

          const revision = projectRevision;
          if (inventory.length === 0) {
            await contain(prefetch);
          }

          if (
            revision !== projectRevision ||
            stopped ||
            signal(() => deps.renderer.isShowing(), false)
          )
            return;

          const afterFetchNow = deps.clock.now();
          pruneInventory(afterFetchNow);
          const decision = decideNow(afterFetchNow, inventory.length > 0);

          if (!decision.show) {
            // Only inventory was missing: everything that protects the person already passed.
            const fallback = deps.fallback;
            if (
              decision.reason === "no-creative" &&
              fallback !== undefined &&
              signal(() => fallback.present(signal(() => deps.ide.themeKind(), "dark")), false)
            ) {
              lastReason = null;
              impressions.push(afterFetchNow);
              fallbackAt = afterFetchNow;
              return;
            }
            lastReason = decision.reason;
            return;
          }

          const next = inventory[0];
          if (next === undefined) return;

          // Warm the asset so the toast never waits on the network to paint.
          await contain(async () => {
            await deps.assets.get(
              signal(() => deps.ide.themeKind(), "dark") === "dark"
                ? next.logoDark
                : next.logoLight,
            );
          });

          // Re-verify after async asset warm so an unfocused or closed window keeps the
          // fetched creative cached in inventory instead of burning it.
          if (
            revision !== projectRevision ||
            stopped ||
            signal(() => deps.renderer.isShowing(), false)
          )
            return;
          const showNow = deps.clock.now();
          const finalDecision = decideNow(showNow, true);
          if (!finalDecision.show) {
            lastReason = finalDecision.reason;
            return;
          }

          lastReason = null;
          inventory.shift();
          impressions.push(showNow);
          deps.renderer.present(
            next,
            signal(() => deps.ide.themeKind(), "dark"),
          );
        });
      } finally {
        ticking = false;
      }
    },

    flushReceipts: () => contain(flushReceipts),
    refreshBalance: () => contain(refreshBalance),

    stop(): void {
      stopped = true;
    },

    onPainted(): void {
      try {
        deps.renderer.onPainted();
      } catch {
        /* contained */
      }
    },

    onFocusChange(focused: boolean): void {
      try {
        deps.renderer.onFocusChange(focused);
      } catch {
        /* contained */
      }
    },

    onThemeChange(theme: ThemeKind): void {
      try {
        deps.renderer.onThemeChange(theme);
      } catch {
        /* contained */
      }
    },

    dismiss(): void {
      try {
        deps.renderer.dismiss();
      } catch {
        /* contained */
      }
    },

    click(): string | null {
      try {
        return deps.renderer.click();
      } catch {
        return null;
      }
    },

    fallbackUnfilled(): void {
      if (fallbackAt === null) return;
      const at = impressions.lastIndexOf(fallbackAt);
      if (at >= 0) impressions.splice(at, 1);
      fallbackAt = null;
    },

    nextSlotAt(): number {
      const last = impressions.at(-1);
      if (last !== undefined) return last + effectiveCaps().minIntervalMs;
      const settleEndsAt = launchedAt + (deps.settings.settleMs ?? SETTLE_MS);
      return Math.max(deps.clock.now(), settleEndsAt);
    },

    lastReason: () => lastReason,
    effectiveCaps,
    balance: () => cachedBalance,
    config: () => remote,
  };
}
