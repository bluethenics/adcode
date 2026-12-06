import { describe, expect, it } from "vitest";
import type { CliAccountLimits } from "../src/shared/cliLimits.ts";
import { QUOTA_SAMPLE_GAP_MS, mergeSamples, parseSamples, samplesFrom, summarizeQuota, type QuotaSample } from "../src/shared/cliQuota.ts";

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;

const account = (key: string, cli: "claude" | "codex", weeklyUsed: number | null, status: CliAccountLimits["status"] = "ok", resetsAt: number | null = NOW + 3 * 24 * HOUR): CliAccountLimits => ({
  account: key, cli, status, plan: null, extra: null, limited: false, message: status === "ok" ? "" : "Signed in with an API key.", checkedAt: NOW,
  bars: weeklyUsed === null ? [] : [{ label: "5-hour", usedPercent: 10, resetsAt: NOW + 2 * HOUR }, { label: "Weekly", usedPercent: weeklyUsed, resetsAt }, { label: "Weekly (Opus)", usedPercent: 90, resetsAt }],
});
const sample = (key: string, used: number, at: number, cli: "claude" | "codex" = "claude"): QuotaSample => ({ account: key, cli, window: "weekly", usedPercent: used, resetsAt: NOW + 3 * 24 * HOUR, at });

describe("the quota summary", () => {
  const limits = [account("claude:a", "claude", 40), account("claude:b", "claude", 75), account("codex:default", "codex", 20), account("claude:key", "claude", null, "api-key"), account("claude:off", "claude", null, "signed-out")];

  it("adds up what is left of every reporting plan, out of 100 each, using the general weekly bar", () => {
    const summary = summarizeQuota({ limits, samples: [], provider: "all", window: "weekly", now: NOW, burnHours: 6, future: "same" });
    expect(summary.counts).toEqual({ all: 4, claude: 3, codex: 1 });
    expect(summary.remaining).toBe(60 + 25 + 80);
    expect(summary.capacity).toBe(300);
    // An API-key account is shown with its status, never as 0% left.
    expect(summary.accounts.find((row) => row.account === "claude:key")).toMatchObject({ remaining: null, status: "api-key" });
  });

  it("filters by provider", () => {
    const summary = summarizeQuota({ limits, samples: [], provider: "codex", window: "weekly", now: NOW, burnHours: 6, future: "same" });
    expect(summary.remaining).toBe(80);
    expect(summary.capacity).toBe(100);
  });

  it("counts a window that has already reset as full", () => {
    const summary = summarizeQuota({ limits: [account("claude:a", "claude", 95, "ok", NOW - 1)], samples: [], provider: "all", window: "weekly", now: NOW, burnHours: 6, future: "same" });
    expect(summary.remaining).toBe(100);
  });

  it("draws no rate, projection or empty time without recorded points", () => {
    const summary = summarizeQuota({ limits, samples: [], provider: "all", window: "weekly", now: NOW, burnHours: 6, future: "same" });
    expect(summary.drainPerHour).toBeNull();
    expect(summary.projection).toEqual([]);
    expect(summary.emptyAt).toBeNull();
    expect(summary.recordedSince).toBeNull();
  });

  it("measures the drain from recorded points and projects when it runs out", () => {
    const one = [account("claude:a", "claude", 40)];
    // 10 points lost over the last 2 hours: 5 an hour, 60 left -> 12 hours.
    const samples = [sample("claude:a", 30, NOW - 2 * HOUR), sample("claude:a", 35, NOW - HOUR)];
    const summary = summarizeQuota({ limits: one, samples, provider: "all", window: "weekly", now: NOW, burnHours: 3, future: "same" });
    expect(summary.drainPerHour).toBe(5);
    expect(summary.accounts[0]!.emptyAt).toBe(NOW + 12 * HOUR);
    expect(summary.emptyAt).not.toBeNull();
    expect(Math.abs(summary.emptyAt! - (NOW + 12 * HOUR))).toBeLessThanOrEqual(15 * 60_000);
    expect(summary.history.map((point) => point.remaining)).toEqual([70, 65, 60]);
    // Half as much use lasts twice as long.
    const half = summarizeQuota({ limits: one, samples, provider: "all", window: "weekly", now: NOW, burnHours: 3, future: "half" });
    expect(half.accounts[0]!.emptyAt).toBe(NOW + 24 * HOUR);
  });

  it("does not count a reset as use", () => {
    const samples = [sample("claude:a", 90, NOW - 2 * HOUR), { ...sample("claude:a", 0, NOW - HOUR), resetsAt: NOW + 7 * 24 * HOUR }];
    const summary = summarizeQuota({ limits: [account("claude:a", "claude", 0)], samples, provider: "all", window: "weekly", now: NOW, burnHours: 3, future: "same" });
    expect(summary.drainPerHour).toBe(0);
    expect(summary.emptyAt).toBeNull();
  });
});

describe("recorded points", () => {
  it("come only from answers with figures, one per window", () => {
    const fresh = samplesFrom([account("claude:a", "claude", 40), account("claude:key", "claude", null, "api-key")]);
    expect(fresh.map((one) => [one.account, one.window, one.usedPercent])).toEqual([["claude:a", "short", 10], ["claude:a", "weekly", 40]]);
  });

  it("are kept no closer together than the gap, and survive a round trip through the file", () => {
    const merged = mergeSamples([sample("claude:a", 30, NOW - 5 * 60_000)], [sample("claude:a", 31, NOW)], NOW);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.usedPercent).toBe(31);
    const spaced = mergeSamples([sample("claude:a", 30, NOW - QUOTA_SAMPLE_GAP_MS)], [sample("claude:a", 31, NOW)], NOW);
    expect(spaced).toHaveLength(2);
    expect(parseSamples(JSON.parse(JSON.stringify(spaced)))).toEqual(spaced);
    expect(parseSamples([{ account: 1 }, null, "x"])).toEqual([]);
  });
});
