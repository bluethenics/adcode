/**
 * Usage → Coding CLIs → Quota: what is left of every Claude Code and Codex plan, together.
 *
 * The figures now come straight from the providers (`cliLimits.ts`). The curve before now is
 * only what ADCode recorded each time it read them (main/cliLimitsHistory.ts), so it starts the
 * day recording began and has gaps where the app was closed. The drain rate and the dashed
 * projection are drawn only from those recorded points: with too few of them in the burn window
 * there is no rate, no projection and no "empty at", rather than a guess.
 *
 * Pure: limits and samples in, a summary out. No DOM, no I/O.
 */
import type { CliAccountLimits } from "./cliLimits.ts";

export type QuotaWindow = "short" | "weekly";
export type QuotaProvider = "all" | "claude" | "codex";
export type QuotaFuture = "same" | "half" | "double";

export const QUOTA_WINDOW_LABEL: Readonly<Record<QuotaWindow, string>> = { short: "5-hour", weekly: "Weekly" };
export const QUOTA_WINDOW_MS: Readonly<Record<QuotaWindow, number>> = { short: 5 * 3_600_000, weekly: 7 * 86_400_000 };
/** How far back (and ahead) the chart reaches for each window. */
export const QUOTA_SPAN_MS: Readonly<Record<QuotaWindow, number>> = { short: 12 * 3_600_000, weekly: 4 * 86_400_000 };
export const QUOTA_FUTURE_RATE: Readonly<Record<QuotaFuture, number>> = { same: 1, half: 0.5, double: 2 };
/** Recorded points are kept this long, and no closer together than this per account and window. */
export const QUOTA_KEEP_MS = 14 * 86_400_000;
export const QUOTA_SAMPLE_GAP_MS = 10 * 60_000;
/** A rate needs points spanning at least this much of the burn window. */
export const QUOTA_MIN_SPAN_MS = 20 * 60_000;
const STEP_MS = 15 * 60_000;
const HOUR_MS = 3_600_000;

export interface QuotaSample {
  readonly account: string;
  readonly cli: "claude" | "codex";
  readonly window: QuotaWindow;
  readonly usedPercent: number;
  readonly resetsAt: number | null;
  readonly at: number;
}

export const windowOf = (label: string): QuotaWindow => (/week/i.test(label) ? "weekly" : "short");

/** The bar standing for a window: the general one ("Weekly") before a model's own ("Weekly (Opus)"). */
function barFor(limits: CliAccountLimits, window: QuotaWindow) {
  const bars = limits.bars.filter((bar) => windowOf(bar.label) === window);
  return bars.find((bar) => !bar.label.includes("(")) ?? bars[0];
}

/** One sample per account and window from the answers that carried figures. */
export function samplesFrom(limits: readonly CliAccountLimits[]): QuotaSample[] {
  const out: QuotaSample[] = [];
  for (const one of limits) {
    if (one.status !== "ok") continue;
    for (const window of ["short", "weekly"] as const) {
      const bar = barFor(one, window);
      if (bar !== undefined) out.push({ account: one.account, cli: one.cli, window, usedPercent: bar.usedPercent, resetsAt: bar.resetsAt, at: one.checkedAt });
    }
  }
  return out;
}

/** History plus a fresh reading: a new point replaces one recorded under QUOTA_SAMPLE_GAP_MS before it. */
export function mergeSamples(history: readonly QuotaSample[], fresh: readonly QuotaSample[], now: number): QuotaSample[] {
  const kept = history.filter((sample) => sample.at > now - QUOTA_KEEP_MS && sample.at <= now + 60_000);
  for (const sample of fresh) {
    const same = (other: QuotaSample) => other.account === sample.account && other.window === sample.window;
    const last = [...kept].reverse().find(same);
    if (last !== undefined && sample.at - last.at < QUOTA_SAMPLE_GAP_MS) kept.splice(kept.lastIndexOf(last), 1);
    kept.push(sample);
  }
  return kept.sort((a, b) => a.at - b.at).slice(-6000);
}

/** Validates what came off disk; anything malformed is dropped. */
export function parseSamples(raw: unknown): QuotaSample[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): QuotaSample[] => {
    const value = item as Partial<QuotaSample> | null;
    if (value === null || typeof value !== "object") return [];
    if (typeof value.account !== "string" || (value.cli !== "claude" && value.cli !== "codex") || (value.window !== "short" && value.window !== "weekly")) return [];
    if (typeof value.usedPercent !== "number" || !Number.isFinite(value.usedPercent) || typeof value.at !== "number" || !Number.isFinite(value.at)) return [];
    const resetsAt = typeof value.resetsAt === "number" && Number.isFinite(value.resetsAt) ? value.resetsAt : null;
    return [{ account: value.account, cli: value.cli, window: value.window, usedPercent: Math.max(0, Math.min(100, value.usedPercent)), resetsAt, at: value.at }];
  });
}

const leftAt = (usedPercent: number, resetsAt: number | null, at: number): number => (resetsAt !== null && resetsAt <= at ? 100 : Math.max(0, 100 - usedPercent));

export interface QuotaAccountRow {
  readonly account: string;
  readonly cli: "claude" | "codex";
  readonly status: CliAccountLimits["status"];
  readonly message: string;
  /** 0-100 left of this window now; null when the account reports no figure for it. */
  readonly remaining: number | null;
  readonly resetsAt: number | null;
  /** Percentage points an hour over the burn window, from recorded points; null with too few. */
  readonly drainPerHour: number | null;
  /** When it would run out before its reset at that rate; null if it lasts or no rate. */
  readonly emptyAt: number | null;
}

export interface QuotaPoint { readonly at: number; readonly remaining: number }

export interface QuotaSummary {
  readonly provider: QuotaProvider;
  readonly window: QuotaWindow;
  /** Accounts with a sign-in, by provider. */
  readonly counts: Readonly<Record<QuotaProvider, number>>;
  /** Whether any account reports each window at all. */
  readonly windows: Readonly<Record<QuotaWindow, boolean>>;
  readonly remaining: number;
  /** 100 for each account reporting this window. */
  readonly capacity: number;
  readonly accounts: readonly QuotaAccountRow[];
  /** Recorded totals, from when every account shown had been recorded, then now. */
  readonly history: readonly QuotaPoint[];
  readonly drainPerHour: number | null;
  readonly projection: readonly QuotaPoint[];
  readonly emptyAt: number | null;
  readonly recordedSince: number | null;
}

export interface QuotaInput {
  readonly limits: readonly CliAccountLimits[];
  readonly samples: readonly QuotaSample[];
  readonly provider: QuotaProvider;
  readonly window: QuotaWindow;
  readonly now: number;
  readonly burnHours: number;
  readonly future: QuotaFuture;
}

/** Points lost per hour across recorded points in the burn window; a rise (a reset) is not use. */
function drainOf(points: readonly QuotaPoint[]): number | null {
  if (points.length < 2) return null;
  const span = points.at(-1)!.at - points[0]!.at;
  if (span < QUOTA_MIN_SPAN_MS) return null;
  let lost = 0;
  for (let index = 1; index < points.length; index++) lost += Math.max(0, points[index - 1]!.remaining - points[index]!.remaining);
  return lost / (span / HOUR_MS);
}

export function summarizeQuota(input: QuotaInput): QuotaSummary {
  const { now, window } = input;
  const signedIn = input.limits.filter((one) => one.status !== "signed-out");
  const counts = {
    all: signedIn.length,
    claude: signedIn.filter((one) => one.cli === "claude").length,
    codex: signedIn.filter((one) => one.cli === "codex").length,
  };
  const windows = {
    short: input.limits.some((one) => one.status === "ok" && barFor(one, "short") !== undefined),
    weekly: input.limits.some((one) => one.status === "ok" && barFor(one, "weekly") !== undefined),
  };
  const shown = signedIn.filter((one) => input.provider === "all" || one.cli === input.provider);
  const rate = QUOTA_FUTURE_RATE[input.future];
  const burnFrom = now - input.burnHours * HOUR_MS;

  const rows: QuotaAccountRow[] = [];
  const series = new Map<string, QuotaPoint[]>();
  for (const one of shown) {
    const bar = one.status === "ok" ? barFor(one, window) : undefined;
    const remaining = bar === undefined ? null : leftAt(bar.usedPercent, bar.resetsAt, now);
    const recorded = input.samples
      .filter((sample) => sample.account === one.account && sample.window === window && sample.at < now)
      .map((sample) => ({ at: sample.at, remaining: leftAt(sample.usedPercent, sample.resetsAt, sample.at) }));
    if (remaining !== null) series.set(one.account, [...recorded, { at: now, remaining }]);
    const drain = remaining === null ? null : drainOf((series.get(one.account) ?? []).filter((point) => point.at >= burnFrom));
    let emptyAt: number | null = null;
    if (remaining !== null && drain !== null && drain > 0) {
      const at = now + (remaining / (drain * rate)) * HOUR_MS;
      if (bar?.resetsAt === null || bar?.resetsAt === undefined || at < bar.resetsAt) emptyAt = Math.round(at);
    }
    rows.push({ account: one.account, cli: one.cli, status: one.status, message: one.message, remaining, resetsAt: bar?.resetsAt ?? null, drainPerHour: drain, emptyAt });
  }

  const reporting = rows.filter((row) => row.remaining !== null);
  const capacity = reporting.length * 100;
  const total = reporting.reduce((sum, row) => sum + row.remaining!, 0);

  // History: only from when every account shown had a recorded point, so no account is guessed.
  const starts = reporting.map((row) => series.get(row.account)![0]!.at);
  const recordedSince = reporting.length === 0 || starts.every((at) => at === now) ? null : Math.max(...starts);
  const history: QuotaPoint[] = [];
  if (recordedSince !== null) {
    const times = [...new Set(reporting.flatMap((row) => series.get(row.account)!.map((point) => point.at)))]
      .filter((at) => at >= recordedSince && at >= now - QUOTA_SPAN_MS[window])
      .sort((a, b) => a - b);
    for (const at of times) {
      const sum = reporting.reduce((acc, row) => {
        const points = series.get(row.account)!;
        const last = [...points].reverse().find((point) => point.at <= at) ?? points[0]!;
        return acc + last.remaining;
      }, 0);
      history.push({ at, remaining: sum });
    }
  } else if (reporting.length > 0) {
    history.push({ at: now, remaining: total });
  }

  const drains = reporting.map((row) => row.drainPerHour);
  const drainPerHour = drains.every((value) => value === null) ? null : drains.reduce<number>((sum, value) => sum + (value ?? 0), 0);

  // Projection at the chosen rate, each account refilling at its reset, then every window after.
  const projection: QuotaPoint[] = [];
  let emptyAt: number | null = null;
  if (drainPerHour !== null && drainPerHour > 0) {
    const state = reporting.map((row) => ({ left: row.remaining!, drain: (row.drainPerHour ?? 0) * rate, resetsAt: row.resetsAt }));
    projection.push({ at: now, remaining: total });
    for (let at = now + STEP_MS; at <= now + QUOTA_SPAN_MS[window]; at += STEP_MS) {
      for (const one of state) {
        one.left = Math.max(0, one.left - one.drain * (STEP_MS / HOUR_MS));
        if (one.resetsAt !== null && at >= one.resetsAt) {
          one.left = 100;
          while (one.resetsAt <= at) one.resetsAt += QUOTA_WINDOW_MS[window];
        }
      }
      const sum = state.reduce((acc, one) => acc + one.left, 0);
      projection.push({ at, remaining: sum });
      if (emptyAt === null && sum <= 0.5) emptyAt = at;
    }
  }

  return {
    provider: input.provider,
    window,
    counts,
    windows,
    remaining: Math.round(total),
    capacity,
    accounts: rows,
    history,
    drainPerHour: drainPerHour === null ? null : Math.round(drainPerHour * 10) / 10,
    projection,
    emptyAt,
    recordedSince,
  };
}
