import { describe, expect, it } from "vitest";
import {
  bucketMsForHours,
  normalizeHealthHours,
  summarizeAdHealth,
  type AdHealthSnapshot,
} from "../src/adHealth.ts";

const NOW = 1_796_912_000_000;
const DAY_MS = 86_400_000;

function baseSnapshot(overrides: Partial<AdHealthSnapshot> = {}): AdHealthSnapshot {
  return {
    config: {
      killSwitch: false,
      minIntervalMs: 60_000,
      dailyCap: 200,
      defaultCpmMicros: "2000000",
      floorCpmMicros: "2000000",
      revSharePercent: 50,
      serveTtlMs: 1_800_000,
      rateWindowMs: 60_000,
      requestsPerWindow: 120,
    },
    windowTotals: {
      serves: 200,
      testServes: 0,
      uniqueUsers: 40,
      expiredServes: 140,
      impressions: 50,
      clicks: 3,
      unbilledReceipts: 0,
      spentMicros: "106000",
    },
    timeline: [
      { at: NOW - 3_600_000, serves: 100, impressions: 25, clicks: 1 },
      { at: NOW - 1_800_000, serves: 100, impressions: 25, clicks: 2 },
    ],
    campaigns: [
      {
        campaignId: "camp-a",
        advertiserId: "adv-a",
        advertiserName: "Alpha",
        advertiserSuspended: false,
        name: "Alpha main",
        status: "active",
        createdAt: NOW - 2 * DAY_MS,
        cpmMicros: "2000000",
        budgetMicros: "10000000",
        spentMicros: "500000",
        targetTags: [],
        approvedCreatives: 2,
        pendingCreatives: 0,
        rejectedCreatives: 0,
        offOriginLogos: 0,
        windowServes: 100,
        windowUniqueUsers: 25,
        windowImpressions: 25,
        windowClicks: 2,
        windowUnbilledReceipts: 0,
        windowSpentMicros: "54000",
        lifetimeServes: 500,
        lifetimeImpressions: 250,
        lifetimeClicks: 10,
        lastServedAt: NOW - 60_000,
        lastImpressionAt: NOW - 120_000,
      },
      {
        campaignId: "camp-b",
        advertiserId: "adv-b",
        advertiserName: "Beta",
        advertiserSuspended: false,
        name: "Beta main",
        status: "active",
        createdAt: NOW - 2 * DAY_MS,
        cpmMicros: "2000000",
        budgetMicros: "10000000",
        spentMicros: "400000",
        targetTags: [],
        approvedCreatives: 1,
        pendingCreatives: 0,
        rejectedCreatives: 0,
        offOriginLogos: 0,
        windowServes: 100,
        windowUniqueUsers: 24,
        windowImpressions: 25,
        windowClicks: 1,
        windowUnbilledReceipts: 0,
        windowSpentMicros: "52000",
        lifetimeServes: 400,
        lifetimeImpressions: 200,
        lifetimeClicks: 5,
        lastServedAt: NOW - 30_000,
        lastImpressionAt: NOW - 90_000,
      },
    ],
    advertiserApi: {
      liveKeys: 2,
      testKeys: 1,
      revokedKeys: 0,
      keysUsedInWindow: 2,
      clicksInWindow: 3,
      conversionsInWindow: 1,
      testConversionsInWindow: 0,
      lastConversionAt: NOW - 600_000,
      keys: [],
      recentEvents: [],
    },
    networks: {
      breakers: [],
      integrityAlerts: [],
      eventsInWindow: [],
      configured: [{ id: "imprezia", name: "Imprezia", provider: "imprezia", enabled: true, updatedAt: NOW - DAY_MS }],
    },
    ...overrides,
  };
}

describe("adHealth diagnostics", () => {
  it("normalizes window hours and bucket sizes", () => {
    expect(normalizeHealthHours("1")).toBe(1);
    expect(normalizeHealthHours("24")).toBe(24);
    expect(normalizeHealthHours("168")).toBe(168);
    expect(normalizeHealthHours("999")).toBe(24);
    expect(normalizeHealthHours(null)).toBe(24);

    expect(bucketMsForHours(1)).toBe(300_000);
    expect(bucketMsForHours(24)).toBe(3_600_000);
    expect(bucketMsForHours(168)).toBe(86_400_000);
  });

  it("reports operational when active campaigns deliver evenly and API is ready", () => {
    const report = summarizeAdHealth(baseSnapshot(), {
      now: NOW,
      windowHours: 24,
      since: NOW - DAY_MS,
      bucketMs: 3_600_000,
      dbLatencyMs: 28,
      advertiserApiReady: true,
      clickSigningConfigured: true,
    });

    expect(report.overall.state).toBe("operational");
    expect(report.overall.errorCount).toBe(0);
    expect(report.overall.warningCount).toBe(0);
    expect(report.summary.deliveringCampaigns).toBe(2);
    expect(report.summary.blockedCampaigns).toBe(0);
    expect(report.windowTotals.verificationRate).toBeCloseTo(53 / 200, 4);
    expect(report.windowTotals.ctr).toBeCloseTo(3 / 50, 4);
    expect(report.advertiserApi.status).toBe("operational");
  });

  it("flags zero-traffic funded campaigns, kill switch outage, open breakers, and missing click signing", () => {
    const snap = baseSnapshot();
    snap.config.killSwitch = true;
    snap.campaigns[1]!.windowServes = 0;
    snap.campaigns[1]!.windowImpressions = 0;
    snap.campaigns[1]!.windowClicks = 0;
    snap.campaigns[1]!.targetTags = ["geo:US", "lang:typescript"];
    snap.networks.breakers = [{ network: "imprezia", open: true, reason: "high error rate", openedAt: NOW - 5_000, closedAt: null }];

    const report = summarizeAdHealth(snap, {
      now: NOW,
      windowHours: 24,
      since: NOW - DAY_MS,
      bucketMs: 3_600_000,
      dbLatencyMs: 42,
      advertiserApiReady: true,
      clickSigningConfigured: false,
    });

    expect(report.overall.state).toBe("outage");
    expect(report.alerts.map((a) => a.id)).toContain("kill-switch");
    expect(report.alerts.map((a) => a.id)).toContain("zero-traffic:camp-b");
    expect(report.alerts.map((a) => a.id)).toContain("breaker:imprezia");
    expect(report.alerts.map((a) => a.id)).toContain("click-signing-missing");
    expect(report.advertiserApi.status).toBe("degraded");
    expect(report.campaigns[1]!.health).toBe("blocked");
    expect(report.campaigns[1]!.issues.map((i) => i.code)).toContain("zero-traffic");
    expect(report.campaigns[1]!.issues.map((i) => i.code)).toContain("narrow-geo");
  });

  it("flags under-delivering share and low serve-to-view conversion", () => {
    const snap = baseSnapshot();
    snap.windowTotals.serves = 1_000;
    snap.windowTotals.impressions = 40;
    snap.windowTotals.clicks = 0;
    snap.campaigns[0]!.windowServes = 950;
    snap.campaigns[0]!.windowImpressions = 38;
    snap.campaigns[0]!.windowClicks = 0;
    snap.campaigns[1]!.windowServes = 50;
    snap.campaigns[1]!.windowImpressions = 2;
    snap.campaigns[1]!.windowClicks = 0;

    const report = summarizeAdHealth(snap, {
      now: NOW,
      windowHours: 24,
      since: NOW - DAY_MS,
      bucketMs: 3_600_000,
      dbLatencyMs: 18,
      advertiserApiReady: true,
      clickSigningConfigured: true,
    });

    expect(report.overall.state).toBe("degraded");
    expect(report.alerts.map((a) => a.id)).toContain("low-global-verification");
    expect(report.campaigns[1]!.issues.map((i) => i.code)).toContain("low-share");
    expect(report.campaigns[1]!.issues.map((i) => i.code)).toContain("low-verification");
  });
});
