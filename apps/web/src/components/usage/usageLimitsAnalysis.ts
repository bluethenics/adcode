import {
  displayLimitWindows,
  type LimitAccount,
  type LimitPool,
  type LimitPoolWindow,
  type LimitProjection,
  projectLimitWindow,
} from "@t3tools/shared/usageLimits";

import type { LimitsSort } from "./usagePagePreferences";

/** Below this much left a window reads as running low even when its pace is fine. */
const LOW_PERCENT = 20;

/** A pool runs out with its first account; otherwise it has the least spare of its accounts. */
export function poolProjection(window: LimitPoolWindow, now: number): LimitProjection | null {
  let worst: LimitProjection | null = null;
  for (const member of window.members) {
    const projection = projectLimitWindow(member.window, now);
    if (projection === null) continue;
    if (
      worst === null ||
      (projection.kind === "runsOut" && (worst.kind === "lasts" || projection.at < worst.at)) ||
      (projection.kind === "lasts" &&
        worst.kind === "lasts" &&
        projection.spareAtResetPercent < worst.spareAtResetPercent)
    ) {
      worst = projection;
    }
  }
  return worst;
}

/** The next reset that gives quota back. */
export function nextRefill(window: LimitPoolWindow, now: number) {
  return window.resets.find((reset) => reset.at > now && reset.restoresPercent > 0) ?? null;
}

type Blocked = { readonly window: LimitPoolWindow; readonly backAt: number | null };

export type PoolStatus =
  | ({ readonly kind: "empty" | "partial" } & Blocked)
  | { readonly kind: "low"; readonly window: LimitPoolWindow; readonly runsOutAt: number | null }
  | { readonly kind: "ok"; readonly window: LimitPoolWindow | null };

/** The models a window limits, by its model list or its label's group ("Gemini Models · Weekly"); null is every model. */
function windowScope(window: LimitPoolWindow): string | null {
  const modelIds = window.members[0]?.window.modelIds;
  if (modelIds && modelIds.length > 0) return [...modelIds].sort().join(",");
  const separator = window.label.indexOf(" · ");
  return separator > 0 ? window.label.slice(0, separator).trim().toLowerCase() : null;
}

/** An unknown refill time sorts last. */
const refillsLater = (left: Blocked, right: Blocked) =>
  left.backAt === null || (right.backAt !== null && left.backAt > right.backAt);

/**
 * A used-up window blocks the models it covers until it refills. The provider is limited when every
 * model is blocked and partly limited when some still have quota; otherwise a projected run-out or
 * the tightest window decides.
 */
export function poolStatus(pool: LimitPool, now: number): PoolStatus {
  const windows = displayLimitWindows(pool);
  // Each scope stays blocked until the last of its used-up windows refills.
  const blocked = new Map<string | null, Blocked>();
  for (const window of windows) {
    if (window.remainingPercent > 0) continue;
    const scope = windowScope(window);
    const next = { window, backAt: nextRefill(window, now)?.at ?? null };
    const current = blocked.get(scope);
    if (!current || refillsLater(next, current)) blocked.set(scope, next);
  }
  if (blocked.size > 0) {
    // A provider-wide block decides alone; otherwise the first scope to refill frees the provider.
    const first =
      blocked.get(null) ??
      [...blocked.values()].reduce((soonest, next) =>
        refillsLater(soonest, next) ? next : soonest,
      );
    const everyModel =
      blocked.has(null) || windows.every((window) => blocked.has(windowScope(window)));
    return { kind: everyModel ? "empty" : "partial", ...first };
  }

  let runsOut: { window: LimitPoolWindow; at: number } | null = null;
  for (const window of windows) {
    const projection = poolProjection(window, now);
    if (projection?.kind === "runsOut" && (runsOut === null || projection.at < runsOut.at)) {
      runsOut = { window, at: projection.at };
    }
  }
  if (runsOut) return { kind: "low", window: runsOut.window, runsOutAt: runsOut.at };

  const tightest = tightestWindow(windows);
  if (tightest && tightest.remainingPercent < LOW_PERCENT) {
    return { kind: "low", window: tightest, runsOutAt: null };
  }
  return { kind: "ok", window: tightest };
}

function tightestWindow(windows: readonly LimitPoolWindow[]): LimitPoolWindow | null {
  let tightest: LimitPoolWindow | null = null;
  for (const window of windows) {
    if (tightest === null || window.remainingPercent < tightest.remainingPercent) tightest = window;
  }
  return tightest;
}

export function sortPools(
  pools: readonly LimitPool[],
  sort: LimitsSort,
  now: number,
): readonly LimitPool[] {
  if (sort === "provider") return pools;
  const key = (pool: LimitPool) => {
    const windows = displayLimitWindows(pool);
    if (sort === "leastLeft") {
      return tightestWindow(windows)?.remainingPercent ?? Number.POSITIVE_INFINITY;
    }
    return Math.min(
      Number.POSITIVE_INFINITY,
      ...windows
        .flatMap((window) => window.resets.filter((reset) => reset.at > now))
        .map((reset) => reset.at),
    );
  };
  return [...pools].sort((left, right) => key(left) - key(right));
}

/** `reported` is false when no account in the pool reports banked resets at all. */
export function poolResetCredits(pool: LimitPool) {
  let reported = false;
  let banked = 0;
  for (const account of pool.accounts) {
    const credits = account.limits.resetCredits;
    if (!credits) continue;
    reported = true;
    banked += credits.availableCount;
  }
  return { reported, banked };
}

function accountExpiries(account: LimitAccount): readonly number[] {
  const credits = account.limits.resetCredits;
  if (!credits || credits.availableCount === 0) return [];
  const dates = credits.options
    ? credits.options.flatMap((option) =>
        option.availableCount > 0 && option.expiresAt ? [option.expiresAt] : [],
      )
    : credits.nextExpiresAt
      ? [credits.nextExpiresAt]
      : [];
  return dates.map((date) => Date.parse(date)).filter(Number.isFinite);
}

export type ResetEvent =
  | {
      readonly kind: "window";
      readonly at: number;
      readonly window: LimitPoolWindow;
      readonly account: LimitAccount;
      readonly resetsAt: string;
    }
  | {
      readonly kind: "credit";
      readonly at: number;
      readonly account: LimitAccount;
      readonly banked: number;
    };

/** Window refills and banked-credit expiries ahead of `now`, soonest first. */
export function poolResetEvents(pool: LimitPool, now: number): readonly ResetEvent[] {
  const events: ResetEvent[] = [];
  for (const window of displayLimitWindows(pool)) {
    for (const reset of window.resets) {
      const resetsAt = reset.member.window.resetsAt;
      if (reset.at <= now || resetsAt === undefined) continue;
      events.push({
        kind: "window",
        at: reset.at,
        window,
        account: reset.member.account,
        resetsAt,
      });
    }
  }
  for (const account of pool.accounts) {
    const banked = account.limits.resetCredits?.availableCount ?? 0;
    const at = Math.min(
      Number.POSITIVE_INFINITY,
      ...accountExpiries(account).filter((t) => t > now),
    );
    if (banked > 0 && Number.isFinite(at)) events.push({ kind: "credit", at, account, banked });
  }
  return events.sort((left, right) => left.at - right.at);
}

/** The oldest probe on the page, which bounds how stale any number shown is. */
export function oldestCheck(pools: readonly LimitPool[]): string | null {
  let oldest: { at: number; iso: string } | null = null;
  for (const pool of pools) {
    for (const account of pool.accounts) {
      const at = Date.parse(account.limits.checkedAt);
      if (Number.isFinite(at) && (oldest === null || at < oldest.at)) {
        oldest = { at, iso: account.limits.checkedAt };
      }
    }
  }
  return oldest?.iso ?? null;
}
