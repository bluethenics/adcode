"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { AdminLoader } from "@/components/AdminLoader";
import { RefreshStamp } from "@/components/RefreshStamp";
import { TimeChart } from "@/components/charts/TimeChart";
import { money, moneyProgress } from "@/components/money";
import { apiFetch, MESSAGES } from "@/lib/api";
import { ago } from "./People";
import "@/components/adminAdHealth.css";

type HealthState = "operational" | "degraded" | "outage";
type IssueSeverity = "error" | "warn" | "info";

export interface AdHealthReportView {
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
  config: {
    killSwitch: boolean;
    minIntervalMs: number;
    dailyCap: number;
    defaultCpmMicros: string;
    floorCpmMicros: string;
    revSharePercent: number;
    serveTtlMs: number;
    rateWindowMs: number;
    requestsPerWindow: number;
  };
  windowTotals: {
    serves: number;
    testServes: number;
    uniqueUsers: number;
    expiredServes: number;
    impressions: number;
    clicks: number;
    unbilledReceipts: number;
    spentMicros: string;
    verificationRate: number | null;
    ctr: number | null;
  };
  timeline: { at: number; serves: number; impressions: number; clicks: number }[];
  alerts: {
    id: string;
    severity: IssueSeverity;
    area: "engine" | "campaign" | "advertiser-api" | "network";
    title: string;
    detail: string;
    href?: string;
  }[];
  campaigns: {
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
    leftMicros: string;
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
    health: "healthy" | "warning" | "blocked" | "inactive";
    verificationRate: number | null;
    ctr: number | null;
    shareOfServes: number | null;
    issues: { code: string; severity: IssueSeverity; label: string; detail: string }[];
  }[];
  summary: {
    activeCampaigns: number;
    deliveringCampaigns: number;
    blockedCampaigns: number;
    warningCampaigns: number;
    pendingCreatives: number;
    totalRemainingMicros: string;
  };
  advertiserApi: {
    status: HealthState;
    storeReady: boolean;
    clickSigningConfigured: boolean;
    liveKeys: number;
    testKeys: number;
    revokedKeys: number;
    keysUsedInWindow: number;
    clicksInWindow: number;
    conversionsInWindow: number;
    testConversionsInWindow: number;
    lastConversionAt: number | null;
    keys: {
      keyId: string;
      advertiserId: string;
      advertiserName: string;
      name: string;
      displayPrefix: string;
      mode: "live" | "test";
      scopes: string[];
      createdAt: number;
      lastUsedAt: number | null;
    }[];
    recentEvents: {
      advertiserId: string;
      advertiserName: string;
      campaignId: string;
      campaignName: string;
      kind: string;
      reason: string | null;
      amountMicros: string | null;
      at: number;
    }[];
  };
  networks: {
    openBreakerCount: number;
    enabledCount: number;
    breakers: { network: string; open: boolean; reason: string | null; openedAt: number | null; closedAt: number | null }[];
    integrityAlerts: { network: string; reason: string; details: string | null; at: number }[];
    eventsInWindow: { networkId: string; event: string; count: number }[];
    configured: { id: string; name: string; provider: string; enabled: boolean; updatedAt: number | null }[];
  };
}

const WINDOWS = [
  { hours: 1, label: "Last 1 hour" },
  { hours: 24, label: "Last 24 hours" },
  { hours: 168, label: "Last 7 days" },
] as const;

const STATE_LABEL: Record<HealthState, string> = {
  operational: "Operational",
  degraded: "Degraded",
  outage: "Outage",
};

const STATE_TONE: Record<HealthState, "ok" | "warn" | "bad"> = {
  operational: "ok",
  degraded: "warn",
  outage: "bad",
};

const HEALTH_TONE: Record<"healthy" | "warning" | "blocked" | "inactive", "ok" | "warn" | "bad" | "quiet"> = {
  healthy: "ok",
  warning: "warn",
  blocked: "bad",
  inactive: "quiet",
};

const HEALTH_LABEL: Record<"healthy" | "warning" | "blocked" | "inactive", string> = {
  healthy: "Delivering",
  warning: "Warning",
  blocked: "Issue / Blocked",
  inactive: "Inactive",
};

const SEVERITY_TONE: Record<IssueSeverity, "bad" | "warn" | "info"> = {
  error: "bad",
  warn: "warn",
  info: "info",
};

const num = (v: number): string => v.toLocaleString("en-US");
const pct = (v: number | null): string => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

function formatDurationMs(ms: number): string {
  if (ms >= 3_600_000) return `${(ms / 3_600_000).toFixed(1).replace(/\.0$/, "")}h`;
  if (ms >= 60_000) return `${Math.round(ms / 60_000)}m`;
  return `${Math.round(ms / 1_000)}s`;
}

function formatBucketLabel(ts: number, hours: number): string {
  const d = new Date(ts);
  if (hours <= 1) return d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
  if (hours <= 24) return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function AdHealthPanel() {
  const { token } = useAuth();
  const [hours, setHours] = useState<number>(24);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [report, setReport] = useState<AdHealthReportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "active" | "issues">("active");
  const [query, setQuery] = useState("");

  const load = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setRefreshing(true);
    const auth = await token();
    const res = await apiFetch<AdHealthReportView>({ path: `/admin/ad-health?hours=${hours}`, token: auth });
    if (res.ok) {
      setReport(res.value);
      setError(null);
    } else {
      setError(
        res.error === "provider-unavailable"
          ? "Ad health snapshot is unavailable — ensure migration 20261210150000_admin_ad_health.sql is applied."
          : MESSAGES[res.error],
      );
    }
    setLoading(false);
    setRefreshing(false);
  }, [hours, token]);

  useEffect(() => {
    void load(true);
  }, [load]);

  useEffect(() => {
    if (!autoRefresh) return;
    const tick = () => {
      if (document.visibilityState === "visible") void load(false);
    };
    const timer = globalThis.setInterval(tick, 30_000);
    return () => globalThis.clearInterval(timer);
  }, [autoRefresh, load]);

  const filteredCampaigns = useMemo(() => {
    if (report === null) return [];
    const needle = query.trim().toLowerCase();
    return report.campaigns.filter((c) => {
      if (filter === "active" && c.status !== "active") return false;
      if (filter === "issues" && c.issues.length === 0) return false;
      if (needle === "") return true;
      return [c.name, c.advertiserName, c.campaignId, c.advertiserId, ...c.targetTags].some((s) =>
        s.toLowerCase().includes(needle),
      );
    });
  }, [report, filter, query]);

  const sortedAlerts = useMemo(() => {
    if (report === null) return [];
    const rank: Record<IssueSeverity, number> = { error: 0, warn: 1, info: 2 };
    return [...report.alerts].sort((a, b) => rank[a.severity] - rank[b.severity]);
  }, [report]);

  if (loading && report === null) {
    return <AdminLoader label="Reading live ad delivery & API health" shape="cards" />;
  }

  return (
    <div className="adh-root">
      {/* ── Top controls ────────────────────────────────────────────────── */}
      <div className="adh-toolbar">
        <div className="adh-toolbar-left">
          <div className="adm-segmented" role="radiogroup" aria-label="Time window">
            {WINDOWS.map((w) => (
              <label key={w.hours} data-on={hours === w.hours}>
                <input
                  type="radio"
                  name="adh-window"
                  checked={hours === w.hours}
                  onChange={() => setHours(w.hours)}
                />
                {w.label}
              </label>
            ))}
          </div>
          <label className="adh-auto-toggle">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Auto-refresh (30s)
          </label>
        </div>
        <div className="adh-toolbar-right">
          <RefreshStamp
            asOf={report?.countedAt ?? null}
            refreshing={refreshing || loading}
            fromCache={false}
            onRefresh={() => void load(false)}
          />
        </div>
      </div>

      {error !== null && (
        <div className="notice" data-tone="error" role="alert">
          {error}{" "}
          <button type="button" className="btn btn-small btn-outline" onClick={() => void load(false)}>
            Retry
          </button>
        </div>
      )}

      {report !== null && (
        <>
          {/* ── Overall Engine & Config Banner ──────────────────────────── */}
          <section className="adh-banner" data-state={report.overall.state} aria-label="Ad engine status">
            <div className="adh-banner-top">
              <div className="adh-banner-title">
                <span className="adm-dot" data-state={report.overall.state} aria-hidden="true" />
                <span>{report.overall.summary}</span>
                <span className="adh-pill" data-tone={STATE_TONE[report.overall.state]}>
                  {STATE_LABEL[report.overall.state]}
                </span>
              </div>
              <div className="adh-quick-links">
                <Link href="/admin/review" className="btn btn-outline btn-small">
                  Creatives {report.summary.pendingCreatives > 0 ? `(${report.summary.pendingCreatives})` : ""}
                </Link>
                <Link href="/admin/ad-networks" className="btn btn-outline btn-small">Networks</Link>
                <Link href="/admin/safety" className="btn btn-outline btn-small">Safety</Link>
                <Link href="/admin/tools" className="btn btn-outline btn-small">Test delivery</Link>
              </div>
            </div>

            <div className="adh-config-strip">
              <span className="adh-config-chip">
                Priority: <strong>Equal share (no bidding)</strong>
              </span>
              <span className="adh-config-chip">
                Flat rate: <strong>{money(report.config.floorCpmMicros)} / 1k</strong>
              </span>
              <span className="adh-config-chip">
                Serve TTL: <strong>{formatDurationMs(report.config.serveTtlMs)}</strong>
              </span>
              <span className="adh-config-chip">
                Daily cap: <strong>{num(report.config.dailyCap)}</strong>
              </span>
              <span className="adh-config-chip">
                Rev share: <strong>{report.config.revSharePercent}%</strong>
              </span>
              <span className="adh-config-chip" data-tone={report.config.killSwitch ? "bad" : undefined}>
                Kill switch: <strong>{report.config.killSwitch ? "ON" : "Off"}</strong>
              </span>
              <span className="adh-config-chip">
                DB query: <strong>{report.dbLatencyMs} ms</strong>
              </span>
            </div>
          </section>

          {/* ── Window KPI Tiles ────────────────────────────────────────── */}
          <div className="adh-kpis">
            <div className="adh-kpi">
              <span className="adh-kpi-label">Ad fetches (serves)</span>
              <strong className="adh-kpi-value">{num(report.windowTotals.serves)}</strong>
              <span className="adh-kpi-sub">
                {num(report.windowTotals.uniqueUsers)} unique developers · {num(report.windowTotals.expiredServes)} expired
              </span>
            </div>
            <div className="adh-kpi">
              <span className="adh-kpi-label">Verified views</span>
              <strong className="adh-kpi-value">{num(report.windowTotals.impressions)}</strong>
              <span className="adh-kpi-sub">
                Serve → view rate: <strong>{pct(report.windowTotals.verificationRate)}</strong>
              </span>
            </div>
            <div className="adh-kpi">
              <span className="adh-kpi-label">Clicks &amp; CTR</span>
              <strong className="adh-kpi-value">{num(report.windowTotals.clicks)}</strong>
              <span className="adh-kpi-sub">
                CTR: <strong>{pct(report.windowTotals.ctr)}</strong> · {num(report.summary.deliveringCampaigns)} delivering now
              </span>
            </div>
            <div className="adh-kpi">
              <span className="adh-kpi-label">Billed spend ({WINDOWS.find((w) => w.hours === hours)?.label.toLowerCase()})</span>
              <strong className="adh-kpi-value">{moneyProgress(report.windowTotals.spentMicros)}</strong>
              <span className="adh-kpi-sub">
                {money(report.summary.totalRemainingMicros)} remaining · {num(report.windowTotals.unbilledReceipts)} unbilled receipts
              </span>
            </div>
          </div>

          {/* ── Active Traffic Issues & Errors ──────────────────────────── */}
          <section className="adm-card" aria-labelledby="adh-alerts-head">
            <header className="adm-card-head">
              <div>
                <h2 id="adh-alerts-head">Traffic issues &amp; errors</h2>
                <p>Live checks across active campaigns, serve-to-view conversion, Advertiser API, and ad networks.</p>
              </div>
              <span className="adh-pill" data-tone={report.overall.errorCount > 0 ? "bad" : report.overall.warningCount > 0 ? "warn" : "ok"}>
                {report.overall.errorCount} errors · {report.overall.warningCount} warnings
              </span>
            </header>
            {sortedAlerts.length === 0 ? (
              <div className="adh-all-clear">
                <span className="adm-dot" data-state="operational" aria-hidden="true" />
                <span>No delivery errors, starved campaigns, or open circuit breakers in this window.</span>
              </div>
            ) : (
              <div className="adh-alerts">
                {sortedAlerts.map((alert) => (
                  <div key={alert.id} className="adh-alert" data-severity={alert.severity}>
                    <div className="adh-alert-main">
                      <strong>{alert.title}</strong>
                      <p>{alert.detail}</p>
                    </div>
                    {alert.href !== undefined && (
                      <Link href={alert.href} className="btn btn-outline btn-small">Inspect →</Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* ── Delivery Over Time Chart ────────────────────────────────── */}
          {report.timeline.length >= 2 && (
            <section className="adm-card" aria-labelledby="adh-chart-head">
              <header className="adm-card-head">
                <div>
                  <h2 id="adh-chart-head">Delivery over time</h2>
                  <p>Exact SQL totals per bucket — compare ad fetches (serves) against verified views and clicks.</p>
                </div>
              </header>
              <TimeChart
                days={report.timeline.map((p) => formatBucketLabel(p.at, hours))}
                series={[
                  { label: "Ad fetches (serves)", color: "#78a9ff", values: report.timeline.map((p) => p.serves) },
                  { label: "Verified views", color: "#3fb27f", values: report.timeline.map((p) => p.impressions) },
                  { label: "Clicks", color: "#f3c16c", values: report.timeline.map((p) => p.clicks) },
                ]}
                summary={`Delivery chart for ${WINDOWS.find((w) => w.hours === hours)?.label}: ${num(report.windowTotals.serves)} serves, ${num(report.windowTotals.impressions)} verified views, ${num(report.windowTotals.clicks)} clicks.`}
              />
            </section>
          )}

          {/* ── Campaign-by-Campaign Diagnostics Table ──────────────────── */}
          <section className="adm-card" aria-labelledby="adh-camps-head">
            <header className="adm-card-head">
              <div>
                <h2 id="adh-camps-head">Campaign delivery &amp; traffic diagnostics</h2>
                <p>
                  Exact window serves, unique reach, verified views, conversion %, budget left, and any reason a campaign is under-delivering.
                </p>
              </div>
              <span className="adm-section-meta">
                {report.summary.activeCampaigns} active · {report.summary.blockedCampaigns} blocked · {report.summary.warningCampaigns} warning
              </span>
            </header>

            <div className="adh-filter-bar">
              <div className="adm-segmented" role="radiogroup" aria-label="Campaign filter">
                {([
                  ["active", `Active (${report.summary.activeCampaigns})`],
                  ["issues", `Issues (${report.campaigns.filter((c) => c.issues.length > 0).length})`],
                  ["all", `All (${report.campaigns.length})`],
                ] as const).map(([key, label]) => (
                  <label key={key} data-on={filter === key}>
                    <input type="radio" name="adh-camp-filter" checked={filter === key} onChange={() => setFilter(key)} />
                    {label}
                  </label>
                ))}
              </div>
              <input
                type="search"
                className="input"
                placeholder="Filter campaign, advertiser, or tag…"
                aria-label="Filter campaigns"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            {filteredCampaigns.length === 0 ? (
              <p className="muted">No campaigns match this filter.</p>
            ) : (
              <div className="adh-table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Campaign</th>
                      <th>Health</th>
                      <th>Serves (users)</th>
                      <th>Views (conv)</th>
                      <th>Clicks (CTR)</th>
                      <th>Budget left</th>
                      <th>Last served</th>
                      <th>Diagnostics</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCampaigns.map((c) => (
                      <tr key={c.campaignId}>
                        <td>
                          <div className="adh-camp-name">
                            <strong>{c.name}</strong>
                            <small>
                              {c.advertiserName} · {c.status} · {c.approvedCreatives} approved
                              {c.pendingCreatives > 0 ? `, ${c.pendingCreatives} pending` : ""}
                            </small>
                            {c.targetTags.length > 0 && (
                              <small>Targets: {c.targetTags.join(", ")}</small>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className="adh-pill" data-tone={HEALTH_TONE[c.health]}>
                            {HEALTH_LABEL[c.health]}
                          </span>
                        </td>
                        <td>
                          <strong>{num(c.windowServes)}</strong>{" "}
                          <small className="muted">
                            ({num(c.windowUniqueUsers)}u{c.shareOfServes !== null ? ` · ${(c.shareOfServes * 100).toFixed(0)}%` : ""})
                          </small>
                        </td>
                        <td>
                          <strong>{num(c.windowImpressions)}</strong>{" "}
                          <small className="muted">
                            ({pct(c.verificationRate)} · {num(c.lifetimeImpressions)} all-time)
                          </small>
                        </td>
                        <td>
                          <strong>{num(c.windowClicks)}</strong>{" "}
                          <small className="muted">
                            ({pct(c.ctr)} · {num(c.lifetimeClicks)} all-time)
                          </small>
                        </td>
                        <td>
                          <strong>{money(c.leftMicros)}</strong>
                          <br />
                          <small className="muted">
                            {moneyProgress(c.spentMicros)} / {money(c.budgetMicros)}
                          </small>
                        </td>
                        <td>
                          {c.lastServedAt === null ? <span className="muted">Never</span> : ago(c.lastServedAt)}
                        </td>
                        <td style={{ textAlign: "left" }}>
                          {c.issues.length === 0 ? (
                            <span className="adh-pill" data-tone="ok">Healthy</span>
                          ) : (
                            <div className="adh-issues-cell">
                              {c.issues.map((issue) => (
                                <span
                                  key={issue.code}
                                  className="adh-pill"
                                  data-tone={SEVERITY_TONE[issue.severity]}
                                  title={issue.detail}
                                >
                                  {issue.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* ── Bottom 2-column: Advertiser API Health & Network Errors ─── */}
          <div className="adh-split">
            <section className="adm-card" aria-labelledby="adh-api-head">
              <header className="adm-card-head">
                <div>
                  <h2 id="adh-api-head">Advertiser API health</h2>
                  <p>Key activity, click signing, conversion ingestion, and recent advertiser actions.</p>
                </div>
                <span className="adh-pill" data-tone={STATE_TONE[report.advertiserApi.status]}>
                  {STATE_LABEL[report.advertiserApi.status]}
                </span>
              </header>

              <div className="adh-mini-grid">
                <div className="adh-mini-stat">
                  <span>API store &amp; click signing</span>
                  <strong>
                    {report.advertiserApi.storeReady ? "Store OK" : "Store down"} ·{" "}
                    {report.advertiserApi.clickSigningConfigured ? "Signing OK" : "No key"}
                  </strong>
                </div>
                <div className="adh-mini-stat">
                  <span>API keys (live / test / revoked)</span>
                  <strong>
                    {num(report.advertiserApi.liveKeys)} / {num(report.advertiserApi.testKeys)} / {num(report.advertiserApi.revokedKeys)}
                  </strong>
                </div>
                <div className="adh-mini-stat">
                  <span>Keys active in window</span>
                  <strong>{num(report.advertiserApi.keysUsedInWindow)}</strong>
                </div>
                <div className="adh-mini-stat">
                  <span>Tracked clicks &amp; conversions</span>
                  <strong>
                    {num(report.advertiserApi.clicksInWindow)} clicks · {num(report.advertiserApi.conversionsInWindow)} conv
                  </strong>
                </div>
              </div>

              <h3 className="adh-subhead">Active API keys</h3>
              {report.advertiserApi.keys.length === 0 ? (
                <p className="muted">No active Advertiser API keys minted yet.</p>
              ) : (
                <div className="adh-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Advertiser</th>
                        <th>Key</th>
                        <th>Mode &amp; scopes</th>
                        <th>Last used</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.advertiserApi.keys.map((k) => (
                        <tr key={k.keyId}>
                          <td><strong>{k.advertiserName}</strong><br /><small className="muted">{k.name}</small></td>
                          <td className="mono">{k.displayPrefix}</td>
                          <td>
                            <span className="adh-pill" data-tone={k.mode === "live" ? "ok" : "quiet"}>{k.mode}</span>{" "}
                            <small className="muted">{k.scopes.join(", ")}</small>
                          </td>
                          <td>{k.lastUsedAt === null ? "Never" : ago(k.lastUsedAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h3 className="adh-subhead">Recent advertiser events</h3>
              {report.advertiserApi.recentEvents.length === 0 ? (
                <p className="muted">No campaign pauses, resumes, or budget moves in this window.</p>
              ) : (
                <ul className="adh-event-list">
                  {report.advertiserApi.recentEvents.slice(0, 8).map((ev, idx) => (
                    <li key={`${ev.campaignId}-${ev.at}-${idx}`}>
                      <span>
                        <strong>{ev.advertiserName}</strong> · {ev.kind.replaceAll("-", " ")} ({ev.campaignName})
                        {ev.reason ? ` · reason: ${ev.reason}` : ""}
                      </span>
                      <small>{ago(ev.at)}</small>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="adm-card" aria-labelledby="adh-net-head">
              <header className="adm-card-head">
                <div>
                  <h2 id="adh-net-head">Ad networks &amp; integrity errors</h2>
                  <p>Fallback partners, circuit breakers, and fraud/integrity alerts.</p>
                </div>
                <span className="adh-pill" data-tone={report.networks.openBreakerCount > 0 ? "bad" : "ok"}>
                  {report.networks.openBreakerCount === 0
                    ? `${report.networks.enabledCount} enabled · 0 open breakers`
                    : `${report.networks.openBreakerCount} open breaker${report.networks.openBreakerCount === 1 ? "" : "s"}`}
                </span>
              </header>

              <h3 className="adh-subhead">Configured ad networks</h3>
              {report.networks.configured.length === 0 ? (
                <p className="muted">No fallback ad networks configured.</p>
              ) : (
                <div className="adh-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Network</th>
                        <th>Provider</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.networks.configured.map((net) => (
                        <tr key={net.id}>
                          <td><strong>{net.name}</strong></td>
                          <td className="mono">{net.provider}</td>
                          <td>
                            <span className="adh-pill" data-tone={net.enabled ? "ok" : "quiet"}>
                              {net.enabled ? "Enabled" : "Off"}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h3 className="adh-subhead">Circuit breakers</h3>
              {report.networks.breakers.length === 0 ? (
                <p className="muted">No circuit breaker trips recorded.</p>
              ) : (
                <ul className="adh-event-list">
                  {report.networks.breakers.map((b) => (
                    <li key={b.network}>
                      <span>
                        <span className="adh-pill" data-tone={b.open ? "bad" : "ok"}>{b.open ? "OPEN" : "Closed"}</span>{" "}
                        <strong>{b.network}</strong> {b.reason ? `· ${b.reason}` : ""}
                      </span>
                      <small>{b.openedAt ? ago(b.openedAt) : ""}</small>
                    </li>
                  ))}
                </ul>
              )}

              <h3 className="adh-subhead">Recent integrity alerts</h3>
              {report.networks.integrityAlerts.length === 0 ? (
                <p className="muted">No ad integrity alerts recorded.</p>
              ) : (
                <ul className="adh-event-list">
                  {report.networks.integrityAlerts.slice(0, 10).map((al, idx) => (
                    <li key={`${al.network}-${al.at}-${idx}`}>
                      <span>
                        <strong>{al.network}</strong> · {al.reason}
                        {al.details ? ` — ${al.details}` : ""}
                      </span>
                      <small>{ago(al.at)}</small>
                    </li>
                  ))}
                </ul>
              )}

              {report.networks.eventsInWindow.length > 0 && (
                <>
                  <h3 className="adh-subhead">Network events in window</h3>
                  <ul className="adh-event-list">
                    {report.networks.eventsInWindow.map((ev) => (
                      <li key={`${ev.networkId}-${ev.event}`}>
                        <span><strong>{ev.networkId}</strong> · {ev.event}</span>
                        <small>{num(ev.count)}</small>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}
