import { describe, expect, it } from "vitest";
import { claudeAccessToken, codexAccessToken, limitsHeadline, parseClaudeLimits, parseCodexLimits, resetsIn, type CliAccountLimits } from "../src/shared/cliLimits.ts";
import { summarizeCliUsage, type CliUsageRecord } from "../src/main/cliUsageModel.ts";
import { cliUsageRoots } from "../src/main/cliUsage.ts";

const NOW = Date.parse("2026-12-04T12:00:00Z");

describe("live plan limits", () => {
  it("reads Claude's usage answer window by window, as sent", () => {
    const parsed = parseClaudeLimits({
      five_hour: { utilization: 42, resets_at: "2026-12-04T14:00:00Z" },
      seven_day: { utilization: 18.25, resets_at: "2026-12-09T00:00:00Z" },
      seven_day_opus: null,
      seven_day_sonnet: { utilization: 3, resets_at: null },
      extra_usage: { is_enabled: true, utilization: 12 },
    });
    expect(parsed).toEqual({
      bars: [
        { label: "5-hour", usedPercent: 42, resetsAt: Date.parse("2026-12-04T14:00:00Z") },
        { label: "Weekly", usedPercent: 18.3, resetsAt: Date.parse("2026-12-09T00:00:00Z") },
        { label: "Weekly (Sonnet)", usedPercent: 3, resetsAt: null },
      ],
      extra: "Extra usage: 12% of the monthly limit",
      limited: false,
    });
    expect(parseClaudeLimits({ five_hour: { utilization: 100, resets_at: null } })?.limited).toBe(true);
  });

  it("reads Codex's usage answer, its windows named by length", () => {
    const parsed = parseCodexLimits({
      plan_type: "plus",
      rate_limit: {
        allowed: true,
        limit_reached: false,
        primary_window: { used_percent: 61, limit_window_seconds: 18_000, reset_at: 1_764_860_400 },
        secondary_window: { used_percent: 20, limit_window_seconds: 604_800, reset_after_seconds: 3600 },
      },
      credits: { has_credits: true, unlimited: false, balance: "12.5" },
    });
    expect(parsed?.plan).toBe("plus");
    expect(parsed?.bars.map((bar) => [bar.label, bar.usedPercent])).toEqual([["5-hour", 61], ["Weekly", 20]]);
    expect(parsed?.bars[0]?.resetsAt).toBe(1_764_860_400_000);
    expect(parsed?.extra).toBe("12.5 credits left");
    expect(parseCodexLimits({ rate_limit: { limit_reached: true, primary_window: { used_percent: 100 } } })?.limited).toBe(true);
  });

  it("shows nothing rather than a guess for an answer it does not recognise", () => {
    expect(parseClaudeLimits({ something: "else" })).toBeNull();
    expect(parseClaudeLimits("nope")).toBeNull();
    expect(parseCodexLimits({ plan_type: "plus" })).toBeNull();
  });

  it("finds the sign-in each CLI saved, and says why when it cannot", () => {
    const token = "t".repeat(40);
    expect(claudeAccessToken({ claudeAiOauth: { accessToken: token, expiresAt: NOW + 60_000 } }, NOW)).toEqual({ token });
    expect(claudeAccessToken({ claudeAiOauth: { accessToken: token, expiresAt: NOW - 1 } }, NOW)).toMatchObject({ status: "expired" });
    expect(claudeAccessToken({}, NOW)).toMatchObject({ status: "signed-out" });
    expect(codexAccessToken({ tokens: { access_token: token, account_id: "acct-1" } })).toEqual({ token, accountId: "acct-1" });
    expect(codexAccessToken({ OPENAI_API_KEY: "sk-test" })).toMatchObject({ status: "api-key" });
    expect(codexAccessToken(null)).toMatchObject({ status: "signed-out" });
  });

  it("says the tightest window in one line", () => {
    const limits: CliAccountLimits = {
      account: "claude:default", cli: "claude", status: "ok", plan: null, extra: null, limited: false, message: "", checkedAt: NOW,
      bars: [{ label: "5-hour", usedPercent: 30, resetsAt: NOW + 90 * 60_000 }, { label: "Weekly", usedPercent: 75, resetsAt: NOW + 3 * 86_400_000 }],
    };
    expect(limitsHeadline(limits, NOW)).toBe("25% left of the weekly limit, resets in 3 days");
    expect(resetsIn(NOW + 130 * 60_000, NOW)).toBe("2 h 10 min");
    expect(resetsIn(NOW + 45 * 60_000, NOW)).toBe("45 min");
    expect(limitsHeadline({ ...limits, status: "expired", message: "Run it once." }, NOW)).toBe("Run it once.");
  });
});

describe("usage per account", () => {
  const record = (account: string | undefined, at: number, output: number): CliUsageRecord => ({
    provider: "claude-code", ...(account === undefined ? {} : { account }), at, model: "claude-sonnet-4-5", sessionId: `s-${account ?? "d"}`,
    input: 100, cacheRead: 0, cacheWrite: 0, cacheWrite1h: 0, output, reasoning: 0, reportedCostUsd: null, dedupeKey: null,
  });

  it("counts each account's folder apart, named as the person named it", () => {
    const view = summarizeCliUsage({
      records: [record("claude:claude-work", NOW - 1000, 50), record("claude:claude-work", NOW - 500, 50), record(undefined, NOW - 2000, 10)],
      limits: [], sources: [], days: 1, now: NOW, price: () => null,
      accountLabels: new Map([["claude:claude-work", "Work"], ["claude:default", "Default"]]),
    });
    expect(view.accounts?.map((row) => [row.account, row.label, row.requests, row.tokens, row.lastAt])).toEqual([
      ["claude:claude-work", "Work", 2, 300, NOW - 500],
      ["claude:default", "Default", 1, 110, NOW - 2000],
    ]);
  });

  it("reads every added account's history folder, once", () => {
    const roots = cliUsageRoots({}, "/home/me", [
      { cli: "claude", id: "default", label: "Default", home: "/home/me/.claude" },
      { cli: "claude", id: "claude-1", label: "Work", home: "/data/cli-accounts/claude-1" },
      { cli: "codex", id: "codex-2", label: "Side", home: "/data/cli-accounts/codex-2" },
    ]);
    expect(roots.map((root) => [root.account, root.dir.replace(/\\/g, "/")])).toEqual([
      ["claude:default", "/home/me/.claude/projects"],
      ["claude:default", "/home/me/.config/claude/projects"],
      ["codex:default", "/home/me/.codex/sessions"],
      ["codex:default", "/home/me/.codex/archived_sessions"],
      ["claude:claude-1", "/data/cli-accounts/claude-1/projects"],
      ["codex:codex-2", "/data/cli-accounts/codex-2/sessions"],
      ["codex:codex-2", "/data/cli-accounts/codex-2/archived_sessions"],
    ]);
  });
});
