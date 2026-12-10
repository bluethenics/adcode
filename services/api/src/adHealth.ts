/**
 * Real-time advertising delivery diagnostics, traffic-issue detection, and Advertiser API health
 * for the admin panel (`GET /v1/admin/ad-health?hours=1|24|168`).
 *
 * Pure summarization over a single database snapshot (`admin_ad_health_snapshot` RPC, migration
 * 20261210150000), so every number is exact (no 1,000-row truncation) and every issue flag is
 * unit-tested without a live database.
 */

export type HealthState = "operational" | "degraded" | "outage";
export type IssueSeverity = "error" | "warn" | "info";

export interface AdHealthConfigView {
  killSwitch: boolean;
  minIntervalMs: number;
  dailyCap: number;
  defaultCpmMicros: string;
  floorCpmMicros: string;
  revSharePercent: number;
  serveTtlMs: number;
  rateWindowMs: number;
  requestsPerWindow: number;
}

export interface AdHealthWindowTotals {
  serves: number;
  testServes: number;
  uniqueUsers: number;
  expiredServes: number;
  impressions: number;
  clicks: number;
  unbilledReceipts: number;
  spentMicros: string;
}

export interface AdHealthTimelinePoint {
  at: number;
  serves: number;
  impressions: number;
  clicks: number;
}

export interface RawCampaignHealth {
  campaignId: string;
  advertiserId: string;
  advertiserName: string;
  advertiserSuspended: boolean;
  name: string;
  status: "active" | "paused" | "ended";
  createdAt: number;
  cpmMicros: string;
  budgetMicros: string;
  spentMicros: string;
  targetTags: string[];
  approvedCreatives: number;
  pendingCreatives: number;
  rejectedCreatives: number;
  offOriginLogos: number;
  windowServes: number;
  windowUniqueUsers: number;
  windowImpressions: number;
  windowClicks: number;
  windowUnbilledReceipts: number;
  windowSpentMicros: string;
  lifetimeServes: number;
  lifetimeImpressions: number;
  lifetimeClicks: number;
  lastServedAt: number | null;
  lastImpressionAt: number | null;
}

export interface AdvertiserApiKeyHealth {
  keyId: string;
  advertiserId: string;
  advertiserName: string;
  name: string;
  displayPrefix: string;
  mode: "live" | "test";
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
}

export interface AdvertiserRecentEvent {
  advertiserId: string;
  advertiserName: string;
  campaignId: string;
  campaignName: string;
  kind: string;
  reason: string | null;
  amountMicros: string | null;
  at: number;
}

export interface AdNetworkBreakerView {
  network: string;
  open: boolean;
  reason: string | null;
  openedAt: number | null;
  closedAt: number | null;
}

export interface AdIntegrityAlertView {
  network: string;
  reason: string;
  details: string | null;
  at: number;
}

export interface AdNetworkEventCount {
  networkId: string;
  event: string;
  count: number;
}

export interface AdNetworkConfiguredView {
  id: string;
  name: string;
  provider: string;
  enabled: boolean;
  updatedAt: number | null;
}

export interface AdHealthSnapshot {
  config: AdHealthConfigView;
  windowTotals: AdHealthWindowTotals;
  timeline: AdHealthTimelinePoint[];
  campaigns: RawCampaignHealth[];
  advertiserApi: {
    liveKeys: number;
    testKeys: number;
    revokedKeys: number;
    keysUsedInWindow: number;
    clicksInWindow: number;
    conversionsInWindow: number;
    testConversionsInWindow: number;
    lastConversionAt: number | null;
    keys: AdvertiserApiKeyHealth[];
    recentEvents: AdvertiserRecentEvent[];
  };
  networks: {
    breakers: AdNetworkBreakerView[];
    integrityAlerts: AdIntegrityAlertView[];
    eventsInWindow: AdNetworkEventCount[];
    configured: AdNetworkConfiguredView[];
  };
}

export interface AdHealthStore {
  snapshot(since: number, now: number, bucketMs: number): Promise<AdHealthSnapshot>;
}

export interface AdHealthAlert {
  id: string;
  severity: IssueSeverity;
  area: "engine" | "campaign" | "advertiser-api" | "network";
  title: string;
  detail: string;
  href?: string;
}

export interface CampaignIssue {
  code:
    | "advertiser-suspended"
    | "no-approved-card"
    | "budget-spent"
    | "budget-low"
    | "zero-traffic"
    | "low-share"
    | "low-verification"
    | "zero-clicks"
    | "narrow-geo"
    | "pending-creatives"
    | "off-origin-logo";
  severity: IssueSeverity;
  label: string;
  detail: string;
}

export interface CampaignHealthView extends RawCampaignHealth {
  leftMicros: string;
  health: "healthy" | "warning" | "blocked" | "inactive";
  verificationRate: number | null;
  ctr: number | null;
  shareOfServes: number | null;
  issues: CampaignIssue[];
}

export interface AdHealthReport {
  countedAt: number;
  windowHours: number;
  since: number;
  bucketMs: number;
  dbLatencyMs: number;
  overall: {
    state: HealthState;
    summary: string;
    errorCount: number;
    warningCount: number;
  };
  config: AdHealthConfigView;
  windowTotals: AdHealthWindowTotals & {
    verificationRate: number | null;
    ctr: number | null;
  };
  timeline: AdHealthTimelinePoint[];
  alerts: AdHealthAlert[];
  campaigns: CampaignHealthView[];
  summary: {
    activeCampaigns: number;
    deliveringCampaigns: number;
    blockedCampaigns: number;
    warningCampaigns: number;
    pendingCreatives: number;
    totalRemainingMicros: string;
  };
  advertiserApi: AdHealthSnapshot["advertiserApi"] & {
    status: HealthState;
    storeReady: boolean;
    clickSigningConfigured: boolean;
  };
  networks: AdHealthSnapshot["networks"] & {
    openBreakerCount: number;
    enabledCount: number;
  };
}

const LOW_BUDGET_MICROS = 1_000_000n;

function toBigInt(value: string): bigint {
  try {
    return BigInt(value);
  } catch {
    return 0n;
  }
}

export function normalizeHealthHours(raw: string | null): number {
  const parsed = Number(raw);
  if (parsed === 1 || parsed === 24 || parsed === 168) return parsed;
  return 24;
}

export function bucketMsForHours(hours: number): number {
  if (hours <= 1) return 5 * 60_000;
  if (hours <= 24) return 60 * 60_000;
  return 24 * 60 * 60_000;
}

export function summarizeAdHealth(
  snapshot: AdHealthSnapshot,
  meta: {
    now: number;
    windowHours: number;
    since: number;
    bucketMs: number;
    dbLatencyMs: number;
    advertiserApiReady: boolean;
    clickSigningConfigured: boolean;
  },
): AdHealthReport {
  const alerts: AdHealthAlert[] = [];

  if (snapshot.config.killSwitch) {
    alerts.push({
      id: "kill-switch",
      severity: "error",
      area: "engine",
      title: "Ad kill switch is ON",
      detail: "All paid ad serving is halted in serving_config. Turn kill_switch off to resume delivery.",
    });
  }

  // Eligible active advertisers (used to flag severe share starvation on equal-priority rotation).
  const deliveringAdvertisers = new Set<string>();
  for (const c of snapshot.campaigns) {
    const left = toBigInt(c.budgetMicros) - toBigInt(c.spentMicros);
    if (c.status === "active" && !c.advertiserSuspended && c.approvedCreatives > 0 && left > 0n) {
      deliveringAdvertisers.add(c.advertiserId);
    }
  }
  const totalWindowServes = snapshot.windowTotals.serves;
  const expectedShare = deliveringAdvertisers.size > 0 ? 1 / deliveringAdvertisers.size : 0;

  // Group serves by advertiser so multi-campaign advertisers are evaluated fairly at the advertiser level.
  const servesByAdvertiser = new Map<string, number>();
  for (const c of snapshot.campaigns) {
    servesByAdvertiser.set(c.advertiserId, (servesByAdvertiser.get(c.advertiserId) ?? 0) + c.windowServes);
  }

  let activeCampaigns = 0;
  let deliveringCampaigns = 0;
  let blockedCampaigns = 0;
  let warningCampaigns = 0;
  let pendingCreatives = 0;
  let totalRemaining = 0n;

  const campaigns: CampaignHealthView[] = snapshot.campaigns.map((c) => {
    const budget = toBigInt(c.budgetMicros);
    const spent = toBigInt(c.spentMicros);
    const left = budget > spent ? budget - spent : 0n;
    const issues: CampaignIssue[] = [];

    pendingCreatives += c.pendingCreatives;
    if (c.status === "active") activeCampaigns += 1;

    const blocked =
      c.status === "active" &&
      (c.advertiserSuspended || c.approvedCreatives === 0 || left <= 0n);

    if (c.status === "active") {
      if (c.advertiserSuspended) {
        issues.push({
          code: "advertiser-suspended",
          severity: "error",
          label: "Advertiser suspended",
          detail: "Account is suspended; campaign cannot deliver.",
        });
      }
      if (c.approvedCreatives === 0) {
        issues.push({
          code: "no-approved-card",
          severity: "error",
          label: "No approved creative",
          detail: c.pendingCreatives > 0
            ? `${c.pendingCreatives} creative(s) waiting in Review.`
            : "Add and approve at least one creative before this campaign can show.",
        });
      }
      if (left <= 0n) {
        issues.push({
          code: "budget-spent",
          severity: "error",
          label: "Budget spent",
          detail: "Campaign has exhausted its funded budget.",
        });
      } else {
        totalRemaining += left;
        if (left < LOW_BUDGET_MICROS) {
          issues.push({
            code: "budget-low",
            severity: "warn",
            label: "Low budget",
            detail: "Less than $1.00 remaining before delivery stops.",
          });
        }
      }

      if (!blocked) {
        deliveringCampaigns += 1;
        const campaignAgeMs = meta.now - c.createdAt;
        if (c.windowServes === 0 && totalWindowServes >= 10 && campaignAgeMs > 15 * 60_000) {
          issues.push({
            code: "zero-traffic",
            severity: "error",
            label: "Zero serves in window",
            detail: c.targetTags.length > 0
              ? `0 serves while ${totalWindowServes.toLocaleString("en-US")} serves ran across ADCode. Check targets (${c.targetTags.join(", ")}).`
              : `0 serves while ${totalWindowServes.toLocaleString("en-US")} serves ran across ADCode.`,
          });
        } else if (
          deliveringAdvertisers.size >= 2 &&
          totalWindowServes >= 40 &&
          expectedShare > 0
        ) {
          const advServes = servesByAdvertiser.get(c.advertiserId) ?? 0;
          const advShare = advServes / totalWindowServes;
          if (advShare < expectedShare * 0.4) {
            issues.push({
              code: "low-share",
              severity: "warn",
              label: "Under-delivering vs equal share",
              detail: `Advertiser received ${(advShare * 100).toFixed(1)}% of serves vs ${(expectedShare * 100).toFixed(0)}% equal share.`,
            });
          }
        }

        if (c.windowServes >= 40) {
          const conv = (c.windowImpressions + c.windowClicks) / c.windowServes;
          if (conv < 0.05) {
            issues.push({
              code: "low-verification",
              severity: "warn",
              label: "Low serve-to-view rate",
              detail: `Only ${(conv * 100).toFixed(1)}% of ${c.windowServes.toLocaleString("en-US")} serves became verified views (prefetch expiry or unfocused windows).`,
            });
          }
        }

        if (c.lifetimeImpressions >= 150 && c.lifetimeClicks === 0) {
          issues.push({
            code: "zero-clicks",
            severity: "info",
            label: "0 clicks so far",
            detail: `${c.lifetimeImpressions.toLocaleString("en-US")} lifetime verified views with 0 clicks — review headline or CTA.`,
          });
        }

        const geoTags = c.targetTags.filter((tag) => tag.startsWith("geo:"));
        if (geoTags.length > 0) {
          issues.push({
            code: "narrow-geo",
            severity: "info",
            label: `Geo-filtered (${geoTags.map((t) => t.slice(4)).join(", ")})`,
            detail: "Only developers in those countries can receive this campaign.",
          });
        }
      }
    }

    if (c.pendingCreatives > 0 && c.approvedCreatives > 0) {
      issues.push({
        code: "pending-creatives",
        severity: "info",
        label: `${c.pendingCreatives} pending creative${c.pendingCreatives === 1 ? "" : "s"}`,
        detail: "Waiting in Creative Review.",
      });
    }

    if (c.offOriginLogos > 0) {
      issues.push({
        code: "off-origin-logo",
        severity: "info",
        label: "External logo proxied",
        detail: `${c.offOriginLogos} creative logo(s) hosted off-origin (auto-proxied by ADCode).`,
      });
    }

    const health: CampaignHealthView["health"] =
      c.status !== "active"
        ? "inactive"
        : blocked || issues.some((i) => i.severity === "error")
          ? "blocked"
          : issues.some((i) => i.severity === "warn")
            ? "warning"
            : "healthy";

    if (c.status === "active") {
      if (health === "blocked") blockedCampaigns += 1;
      else if (health === "warning") warningCampaigns += 1;
    }

    const verificationRate =
      c.windowServes > 0 ? (c.windowImpressions + c.windowClicks) / c.windowServes : null;
    const ctr =
      c.windowImpressions > 0 ? c.windowClicks / c.windowImpressions : null;
    const shareOfServes =
      totalWindowServes > 0 && c.status === "active" ? c.windowServes / totalWindowServes : null;

    return {
      ...c,
      leftMicros: left.toString(),
      health,
      verificationRate,
      ctr,
      shareOfServes,
      issues,
    };
  });

  // Top-level alerts rolled up from campaigns, networks, and Advertiser API.
  const zeroTrafficCampaigns = campaigns.filter((c) => c.issues.some((i) => i.code === "zero-traffic"));
  for (const c of zeroTrafficCampaigns) {
    alerts.push({
      id: `zero-traffic:${c.campaignId}`,
      severity: "error",
      area: "campaign",
      title: `${c.advertiserName} · ${c.name} has 0 serves`,
      detail: c.issues.find((i) => i.code === "zero-traffic")!.detail,
      href: `/admin/ads?tab=advertisers&q=${encodeURIComponent(c.campaignId)}`,
    });
  }

  const noCardCampaigns = campaigns.filter((c) => c.issues.some((i) => i.code === "no-approved-card"));
  if (noCardCampaigns.length > 0) {
    alerts.push({
      id: "no-approved-cards",
      severity: "warn",
      area: "campaign",
      title: `${noCardCampaigns.length} live campaign${noCardCampaigns.length === 1 ? "" : "s"} missing an approved creative`,
      detail: noCardCampaigns.map((c) => `${c.advertiserName} (${c.name})`).join(", "),
      href: "/admin/review",
    });
  }

  if (pendingCreatives > 0) {
    alerts.push({
      id: "pending-creatives",
      severity: "info",
      area: "campaign",
      title: `${pendingCreatives} creative${pendingCreatives === 1 ? "" : "s"} waiting for review`,
      detail: "Approve or reject queued ads so advertisers start delivering immediately.",
      href: "/admin/review",
    });
  }

  const windowVerificationRate =
    snapshot.windowTotals.serves > 0
      ? (snapshot.windowTotals.impressions + snapshot.windowTotals.clicks) / snapshot.windowTotals.serves
      : null;

  if (snapshot.windowTotals.serves >= 100 && windowVerificationRate !== null && windowVerificationRate < 0.08) {
    alerts.push({
      id: "low-global-verification",
      severity: "warn",
      area: "engine",
      title: `Low serve-to-view rate (${(windowVerificationRate * 100).toFixed(1)}%)`,
      detail: `${snapshot.windowTotals.impressions.toLocaleString("en-US")} verified views from ${snapshot.windowTotals.serves.toLocaleString("en-US")} serves. Prefetched ads may be expiring unused before display.`,
    });
  }

  if (snapshot.windowTotals.unbilledReceipts >= 20) {
    alerts.push({
      id: "unbilled-receipts",
      severity: "warn",
      area: "engine",
      title: `${snapshot.windowTotals.unbilledReceipts.toLocaleString("en-US")} unbilled receipts in window`,
      detail: "Receipts accepted at $0 cost (daily/click cap reached, account held in earnings review, or test serves).",
      href: "/admin/money?tab=review",
    });
  }

  const openBreakers = snapshot.networks.breakers.filter((b) => b.open);
  for (const breaker of openBreakers) {
    alerts.push({
      id: `breaker:${breaker.network}`,
      severity: "error",
      area: "network",
      title: `Ad network circuit breaker OPEN: ${breaker.network}`,
      detail: breaker.reason ?? "Paused automatically by ad safety checks.",
      href: "/admin/safety",
    });
  }

  const recentIntegrity = snapshot.networks.integrityAlerts.filter((a) => a.at >= meta.since);
  if (recentIntegrity.length > 0) {
    alerts.push({
      id: "integrity-alerts",
      severity: "warn",
      area: "network",
      title: `${recentIntegrity.length} ad integrity alert${recentIntegrity.length === 1 ? "" : "s"} in window`,
      detail: recentIntegrity.slice(0, 3).map((a) => `${a.network}: ${a.reason}`).join(" · "),
      href: "/admin/safety",
    });
  }

  if (!meta.advertiserApiReady) {
    alerts.push({
      id: "advertiser-api-unavailable",
      severity: "error",
      area: "advertiser-api",
      title: "Advertiser API store is not configured",
      detail: "/v1/advertiser-api/* endpoints are returning 503 until advertiser_api tables are wired.",
    });
  } else if (!meta.clickSigningConfigured) {
    alerts.push({
      id: "click-signing-missing",
      severity: "warn",
      area: "advertiser-api",
      title: "Click-tracking signing key is not configured",
      detail: "Set ADCODE_CLICK_SIGNING_KEY so advertisers using conversion API keys receive signed click redirects.",
    });
  }

  const errorCount = alerts.filter((a) => a.severity === "error").length;
  const warningCount = alerts.filter((a) => a.severity === "warn").length;

  const overallState: HealthState =
    snapshot.config.killSwitch || !meta.advertiserApiReady
      ? "outage"
      : errorCount > 0 || warningCount > 0
        ? "degraded"
        : "operational";

  const overallSummary =
    overallState === "outage"
      ? snapshot.config.killSwitch
        ? "Ad serving is paused (kill switch ON)"
        : "Advertiser API unavailable"
      : overallState === "degraded"
        ? errorCount > 0
          ? `${errorCount} active error${errorCount === 1 ? "" : "s"} and ${warningCount} warning${warningCount === 1 ? "" : "s"} detected`
          : `${warningCount} delivery warning${warningCount === 1 ? "" : "s"} to check`
        : deliveringCampaigns > 0
          ? `All systems healthy · ${deliveringCampaigns} campaign${deliveringCampaigns === 1 ? "" : "s"} delivering normally`
          : "Ad engine & Advertiser API healthy (no funded direct campaigns live)";

  const advertiserApiStatus: HealthState = !meta.advertiserApiReady
    ? "outage"
    : !meta.clickSigningConfigured
      ? "degraded"
      : "operational";

  const windowCtr =
    snapshot.windowTotals.impressions > 0
      ? snapshot.windowTotals.clicks / snapshot.windowTotals.impressions
      : null;

  return {
    countedAt: meta.now,
    windowHours: meta.windowHours,
    since: meta.since,
    bucketMs: meta.bucketMs,
    dbLatencyMs: meta.dbLatencyMs,
    overall: {
      state: overallState,
      summary: overallSummary,
      errorCount,
      warningCount,
    },
    config: snapshot.config,
    windowTotals: {
      ...snapshot.windowTotals,
      verificationRate: windowVerificationRate,
      ctr: windowCtr,
    },
    timeline: snapshot.timeline,
    alerts,
    campaigns,
    summary: {
      activeCampaigns,
      deliveringCampaigns,
      blockedCampaigns,
      warningCampaigns,
      pendingCreatives,
      totalRemainingMicros: totalRemaining.toString(),
    },
    advertiserApi: {
      ...snapshot.advertiserApi,
      status: advertiserApiStatus,
      storeReady: meta.advertiserApiReady,
      clickSigningConfigured: meta.clickSigningConfigured,
    },
    networks: {
      ...snapshot.networks,
      openBreakerCount: openBreakers.length,
      enabledCount: snapshot.networks.configured.filter((n) => n.enabled).length,
    },
  };
}
