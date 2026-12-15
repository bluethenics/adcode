"use client";

import Link from "next/link";
import { useCallback, useMemo } from "react";
import { AdminShell } from "@/components/AdminShell";
import { useAuth } from "@/components/AuthProvider";
import { money } from "@/components/money";
import { apiFetch, type AdminOverviewView } from "@/lib/api";
import { dollars, parseGrowth, type Growth } from "@/lib/growth";
import { LEVEL_LABELS, parseStatusView, type StatusModel, type StatusView } from "@/lib/statusView";
import { Icon } from "@/components/Icon";
import { RefreshStamp } from "@/components/RefreshStamp";
import { useCachedResource } from "@/lib/adminCache";
import { ArrowRight, ArrowUpRight } from "lucide";
import type { AdHealthReportView } from "./_sections/AdHealthPanel";
import "@/components/adminAdHealth.css";

/**
 * The front desk: what needs a decision, how ADCode is doing, and whether the AI is up.
 *
 * Three questions, in the order somebody opening the panel asks them. "Is anything waiting on
 * me?" - the queues, coloured only when they hold something. "Is it growing?" - five numbers
 * with a month of shape behind each and the change against the week before, because a number
 * without a comparison cannot be read. "Is the AI working?" - the same measurements as the
 * public status page, plus how many people will be emailed when it is not.
 *
 * Everything here is a summary with a door: each card links to the page where the work or the
 * detail is. Nothing is computed that the API did not already send.
 */
export default function AdminPage() {
  const data = useOverviewData();
  return (
    <AdminShell title="Overview" subtitle="Queues waiting on you, live ad delivery & API health, growth pulse, and AI status."
      overview={data.failed || data.fromCache ? null : data.value}
      actions={<RefreshStamp asOf={data.asOf} refreshing={data.refreshing} fromCache={data.fromCache} onRefresh={() => void data.refresh()} />}>
      <Overview data={data} />
    </AdminShell>
  );
}

/** Raw API answers, kept as they came so the browser can show them again instantly. */
interface OverviewBundle {
  overview: AdminOverviewView | null;
  growth: unknown;
  status: unknown;
  subscribers: Subscribers | null;
  adHealth: AdHealthReportView | null;
}

function useOverviewData() {
  const { token } = useAuth();
  const load = useCallback(async (signal: AbortSignal): Promise<OverviewBundle | null> => {
    const auth = await token();
    const [overview, growth, status, subscribers, adHealth] = await Promise.all([
      apiFetch<AdminOverviewView>({ path: "/admin/overview", token: auth, signal }),
      apiFetch<unknown>({ path: "/admin/growth", token: auth, signal }),
      apiFetch<unknown>({ path: "/status", token: auth, signal }),
      apiFetch<Subscribers>({ path: "/admin/status/subscribers", token: auth, signal }),
      apiFetch<AdHealthReportView>({ path: "/admin/ad-health?hours=24", token: auth, signal }),
    ]);
    if (!overview.ok && !growth.ok && !status.ok && !subscribers.ok && !adHealth.ok) return null;
    return {
      overview: overview.ok ? overview.value : null,
      growth: growth.ok ? growth.value : null,
      status: status.ok ? status.value : null,
      subscribers: subscribers.ok ? subscribers.value : null,
      adHealth: adHealth.ok ? adHealth.value : null,
    };
  }, [token]);
  return useCachedResource("overview", load);
}

interface Subscribers {
  active: number;
  models: number;
  incidents: number;
  pending: number;
}

const number = new Intl.NumberFormat("en-US");
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
/** Exact below a hundred thousand; compact above, with the exact figure in the tooltip. */
const big = (value: number): string => (value >= 100_000 ? compact.format(value) : number.format(value));
const plural = (count: number, one: string, many: string): string => `${number.format(count)} ${count === 1 ? one : many}`;
/** Money is never broken across lines: from $100k up it reads "$12.3M", exact in the tooltip. */
const bigDollars = (micros: bigint): string =>
  micros >= 100_000_000_000n
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 1 }).format(Number(micros / 1_000_000n))
    : dollars(micros);

function Overview({ data }: { data: ReturnType<typeof useOverviewData> }) {
  const bundle = data.value;
  const counts = bundle?.overview ?? null;
  const growth = useMemo<Growth | null>(() => bundle?.growth == null ? null : parseGrowth(bundle.growth), [bundle]);
  const status = useMemo<StatusView | null>(() => bundle?.status == null ? null : parseStatusView(bundle.status), [bundle]);
  const subscribers = bundle?.subscribers ?? null;
  const adHealth = bundle?.adHealth ?? null;
  const loaded = data.asOf !== null || data.failed;

  return (
    <div className="adm-overview">
      {data.failed && (
        <div className="notice" data-tone="error" role="alert">
          {bundle ? "Refresh failed. Showing the last available figures." : "Could not load the overview. Use Refresh to try again."}
        </div>
      )}
      <Queues counts={counts} adHealth={adHealth} loaded={loaded} saved={bundle !== null && (data.fromCache || data.failed)} />
      <AdHealthOverviewCard adHealth={adHealth} loaded={loaded} />
      <Pulse growth={growth} loaded={loaded} />
      <div className="adm-split">
        <ModelHealth status={status} loaded={loaded} />
        <Alerts subscribers={subscribers} loaded={loaded} />
      </div>
      <p className="adm-footnote">
        Press <kbd>Ctrl K</kbd> to open any page, or press <kbd>/</kbd> to paste any id or email.
      </p>
    </div>
  );
}

/* ── Needs you ───────────────────────────────────────────────────────────── */

function Queues({ counts, adHealth, loaded, saved }: {
  counts: AdminOverviewView | null;
  adHealth: AdHealthReportView | null;
  loaded: boolean;
  saved: boolean;
}) {
  const adProblems = adHealth === null ? undefined : adHealth.overall.errorCount + adHealth.overall.warningCount;
  const queues = [
    { href: "/admin/ads", count: adProblems, label: "Ad traffic alerts", hint: adHealth === null ? "Live delivery & API" : adHealth.overall.summary, clear: "Ad delivery healthy" },
    { href: "/admin/review", count: counts?.creativesWaiting, label: "Creatives to review", hint: "Ads waiting before delivery", clear: "No ads waiting" },
    { href: "/admin/money", count: counts?.withdrawalsPending, label: "Pending payouts", hint: counts === null ? "Withdrawals" : `${money(counts.pendingWithdrawalMicros)} held`, clear: "No withdrawals waiting" },
    { href: "/admin/review?tab=feedback", count: counts?.reportsOpen, label: "Reports to answer", hint: "From inside ADCode", clear: "Inbox zero" },
  ];
  const waiting = queues.reduce((total, queue) => total + (queue.count ?? 0), 0);
  const summary = !loaded ? "Counting…"
    : saved ? "Saved counts"
    : counts === null && adHealth === null ? "Counts unavailable"
    : counts === null || adHealth === null ? "Partial counts"
    : waiting === 0 ? "All clear" : `${number.format(waiting)} waiting`;
  return (
    <section className="adm-section" aria-labelledby="adm-queues-heading">
      <header className="adm-section-head">
        <h2 id="adm-queues-heading">Needs you</h2>
        <span className="adm-section-meta">{summary}</span>
      </header>
      <div className="adm-queues">
        {queues.map((queue) => {
          const busy = (queue.count ?? 0) > 0;
          return (
            <Link key={queue.href} href={queue.href} className="adm-queue" data-waiting={busy}>
              <span className="adm-queue-count" title={queue.count === undefined ? undefined : number.format(queue.count)}>
                {queue.count === undefined ? "—" : big(queue.count)}
              </span>
              <span className="adm-queue-label">{queue.label}</span>
              <span className="adm-queue-hint">{busy || saved || queue.count === undefined ? queue.hint : queue.clear}</span>
              <span className="adm-queue-go" aria-hidden="true">{busy ? "Inspect" : "Open"} <Icon node={ArrowRight} /></span>
            </Link>
          );
        })}
        <div className="adm-queue-quiet">
          <span className="adm-queue-label">{saved ? "Last reported" : "In ADCode"}</span>
          <span className="adm-queue-facts">
            <Link href="/admin/content?tab=notices">{counts === null ? "— active notices" : plural(counts.noticesActive, "active notice", "active notices")}</Link>
            <Link href="/admin/ads?tab=advertisers">{counts === null ? "— advertisers" : plural(counts.advertisers, "advertiser", "advertisers")}</Link>
          </span>
        </div>
      </div>
    </section>
  );
}

/* ── Ad engine & Advertiser API health ───────────────────────────────────── */

function AdHealthOverviewCard({ adHealth, loaded }: { adHealth: AdHealthReportView | null; loaded: boolean }) {
  return (
    <section className="adm-card" aria-labelledby="adm-ad-health-heading">
      <header className="adm-card-head">
        <div>
          <h2 id="adm-ad-health-heading">Ad delivery &amp; Advertiser API (24h)</h2>
          <p>Exact SQL counts across active campaigns, serve-to-view conversion, and API keys.</p>
        </div>
        {adHealth !== null && (
          <span className="adm-state" data-state={adHealth.overall.state}>
            <span className="adm-dot" data-state={adHealth.overall.state} aria-hidden="true" />
            {adHealth.overall.state === "operational" ? "Operational" : adHealth.overall.state === "degraded" ? "Degraded" : "Outage"}
          </span>
        )}
      </header>
      {adHealth === null ? (
        <p className="adm-empty">{loaded ? "Ad health snapshot could not be loaded. Open Ad health & delivery or refresh." : "Checking ad engine…"}</p>
      ) : (
        <>
          <dl className="adm-facts">
            <div><dt>Ad fetches (24h)</dt><dd>{number.format(adHealth.windowTotals.serves)}</dd></div>
            <div><dt>Verified views (24h)</dt><dd>{number.format(adHealth.windowTotals.impressions)}</dd></div>
            <div><dt>Serve → view</dt><dd>{adHealth.windowTotals.verificationRate === null ? "—" : `${(adHealth.windowTotals.verificationRate * 100).toFixed(1)}%`}</dd></div>
            <div><dt>Clicks (24h)</dt><dd>{number.format(adHealth.windowTotals.clicks)}</dd></div>
            <div><dt>Delivering campaigns</dt><dd>{number.format(adHealth.summary.deliveringCampaigns)} / {number.format(adHealth.summary.activeCampaigns)}</dd></div>
            <div><dt>Advertiser API</dt><dd>{adHealth.advertiserApi.status === "operational" ? `OK (${adHealth.advertiserApi.liveKeys} live keys)` : adHealth.advertiserApi.status}</dd></div>
          </dl>
          {adHealth.alerts.length > 0 && (
            <div className="adh-alerts" style={{ marginTop: 12 }}>
              {adHealth.alerts.slice(0, 3).map((alert) => (
                <div key={alert.id} className="adh-alert" data-severity={alert.severity}>
                  <div className="adh-alert-main">
                    <strong>{alert.title}</strong>
                    <p>{alert.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <footer className="adm-card-foot">
        <Link href="/admin/ads" className="adm-cta">Open Ad health &amp; delivery</Link>
        <Link href="/admin/ads?tab=active">Active ads <Icon node={ArrowRight} /></Link>
      </footer>
    </section>
  );
}

/* ── Pulse ───────────────────────────────────────────────────────────────── */

/** Change of the last seven days against the seven before, or null without two full weeks. */
function weekChange(values: number[], mode: "sum" | "mean"): number | null {
  if (values.length < 14) return null;
  const total = (slice: number[]) => slice.reduce((sum, value) => sum + value, 0) / (mode === "mean" ? slice.length : 1);
  const recent = total(values.slice(-7)), before = total(values.slice(-14, -7));
  if (before === 0) return null;
  return Math.round(((recent - before) / before) * 1000) / 10;
}

function Sparkline({ values, label }: { values: number[]; label: string }) {
  if (values.length < 2) return <span className="adm-spark adm-spark-empty" aria-hidden="true" />;
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const width = 120, height = 32, span = max - min || 1;
  const points = values.map((value, index) => `${((index / (values.length - 1)) * width).toFixed(1)},${(height - 2 - ((value - min) / span) * (height - 4)).toFixed(1)}`);
  return (
    <svg className="adm-spark" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={label}>
      <polyline points={`0,${height} ${points.join(" ")} ${width},${height}`} className="adm-spark-fill" />
      <polyline points={points.join(" ")} className="adm-spark-line" />
    </svg>
  );
}

function Delta({ value }: { value: number | null }) {
  if (value === null) return <span className="adm-delta" data-trend="none">No earlier week</span>;
  const trend = value > 0.5 ? "up" : value < -0.5 ? "down" : "flat";
  return (
    <span className="adm-delta" data-trend={trend} title="Last 7 days against the 7 before">
      {trend === "up" ? "▲" : trend === "down" ? "▼" : "–"} {Math.abs(value).toFixed(Math.abs(value) < 10 ? 1 : 0)}%
      <span className="adm-delta-note"> vs last week</span>
    </span>
  );
}

function Pulse({ growth, loaded }: { growth: Growth | null; loaded: boolean }) {
  const daily = growth?.daily ?? [];
  const active = daily.map((day) => day.active), joined = daily.map((day) => day.joined), ads = daily.map((day) => day.adsShown);
  const returning = daily.map((day) => day.returning);
  const returnTrend = returning.every((n) => n !== null) ? returning : [];
  const kpis = growth === null ? [] : [
    { label: "Active, last 24 hours", value: growth.active1d, sub: `${number.format(growth.active7d)} in 7 days · ${number.format(growth.active30d)} in 30`, spark: active, delta: weekChange(active, "mean"), href: "/admin/growth" },
    { label: "New developers, 7 days", value: growth.joined7d, sub: `${number.format(growth.developers)} have used ADCode`, spark: joined, delta: weekChange(joined, "sum"), href: "/admin/growth" },
    { label: "Came back, 7 days", value: growth.returning7d, sub: growth.returning7d === null ? "Return count unavailable" : `Of ${number.format(growth.active7d)} active this week`, spark: returnTrend, delta: weekChange(returnTrend, "mean"), href: "/admin/retention" },
    { label: "Ads shown, 7 days", value: growth.adsShown7d, sub: `${growth.networkAdsShown7d === null ? "" : `${number.format(growth.networkAdsShown7d)} from Zeekend · `}${number.format(growth.clicks)} clicks all time`, spark: ads, delta: weekChange(ads, "sum"), href: "/admin/analytics" },
  ];
  return (
    <section className="adm-section" aria-labelledby="adm-pulse-heading">
      <header className="adm-section-head">
        <h2 id="adm-pulse-heading">Pulse</h2>
        <span className="adm-section-meta">
          {growth ? "Last 30 days" : loaded ? "Unavailable" : "Loading…"}
        </span>
      </header>
      {growth === null ? (
        <p className="adm-empty">{loaded ? "Growth numbers could not be loaded. Open Growth for details, or refresh." : "Counting…"}</p>
      ) : (
        <div className="adm-kpis">
          {kpis.map((kpi) => (
            <Link key={kpi.label} href={kpi.href} className="adm-kpi">
              <span className="adm-kpi-label">{kpi.label}</span>
              <strong className="adm-kpi-value" title={kpi.value === null ? undefined : number.format(kpi.value)}>{kpi.value === null ? "—" : big(kpi.value)}</strong>
              {kpi.value !== null && kpi.spark.length > 0 && (
                <>
                  <Delta value={kpi.delta} />
                  <Sparkline values={kpi.spark} label={`${kpi.label}, daily for the last ${String(kpi.spark.length)} days`} />
                </>
              )}
              <span className="adm-kpi-sub">{kpi.sub}</span>
            </Link>
          ))}
          <Link href="/admin/money" className="adm-kpi adm-kpi-money">
            <span className="adm-kpi-label">Earned by developers</span>
            <strong className="adm-kpi-value" title={dollars(growth.creditedMicros)}>{bigDollars(growth.creditedMicros)}</strong>
            <span className="adm-kpi-sub">{growth.paidOutMicros === null ? "Credited from billed views and clicks" : `${bigDollars(growth.paidOutMicros)} paid out so far`}</span>
          </Link>
        </div>
      )}
    </section>
  );
}

/* ── Model health ────────────────────────────────────────────────────────── */

const speed = (ms: number | null): string => (ms === null ? "—" : ms >= 1_000 ? `${(ms / 1_000).toFixed(1)}s` : `${String(Math.round(ms))}ms`);

function ModelRow({ model }: { model: StatusModel }) {
  const recent = model.days.slice(-14);
  return (
    <li className="adm-model" data-state={model.state}>
      <span className="adm-dot" data-state={model.state} aria-hidden="true" />
      <span className="adm-model-name">
        <b title={model.name}>{model.name}</b>
        <small>{`${LEVEL_LABELS[model.state] ?? model.state} · ${model.providerName}`}</small>
      </span>
      <span className="adm-model-days" aria-label={`Last ${String(recent.length)} days`}>
        {recent.map((day) => <i key={day.day} data-level={day.level} title={`${day.day}: ${number.format(day.turns)} turns, ${number.format(day.errors)} errors`} />)}
      </span>
      <span className="adm-model-num" title="Uptime over 90 days">{model.uptimePct === null ? "—" : `${model.uptimePct.toFixed(2)}%`}</span>
      <span className="adm-model-num adm-model-speed" title="Average answer time, 7 days">{speed(model.avgMs)}</span>
    </li>
  );
}

function ModelHealth({ status, loaded }: { status: StatusView | null; loaded: boolean }) {
  return (
    <section className="adm-card" aria-labelledby="adm-health-heading">
      <header className="adm-card-head">
        <div>
          <h2 id="adm-health-heading">Included AI</h2>
          <p>Measured from real turns, same as the public status page.</p>
        </div>
        {status !== null && (
          <span className="adm-state" data-state={status.overall.state}>
            <span className="adm-dot" data-state={status.overall.state} aria-hidden="true" />
            {status.overall.state === "operational" ? "Operational" : LEVEL_LABELS[status.overall.state] ?? status.overall.state}
          </span>
        )}
      </header>
      {status === null ? (
        <p className="adm-empty">{loaded ? "The status service did not answer." : "Loading…"}</p>
      ) : status.models.length === 0 ? (
        <p className="adm-empty">No included model has served a request yet.</p>
      ) : (
        <>
          {status.overall.state !== "operational" && <p className="adm-callout" data-state={status.overall.state}>{status.overall.title}</p>}
          <div className="adm-model-legend" aria-hidden="true"><span>Model</span><span>14 days</span><span>Uptime</span><span>Speed</span></div>
          <ul className="adm-models">{status.models.map((model) => <ModelRow key={`${model.provider}:${model.model}`} model={model} />)}</ul>
        </>
      )}
      <footer className="adm-card-foot">
        <Link href="/admin/status" className="adm-cta">Post an incident</Link>
        <a href="/status" target="_blank" rel="noreferrer">Public page <Icon node={ArrowUpRight} /></a>
      </footer>
    </section>
  );
}

/* ── Alerts ──────────────────────────────────────────────────────────────── */

function Alerts({ subscribers, loaded }: { subscribers: Subscribers | null; loaded: boolean }) {
  return (
    <section className="adm-card" aria-labelledby="adm-alerts-heading">
      <header className="adm-card-head">
        <div>
          <h2 id="adm-alerts-heading">Status email alerts</h2>
          <p>People who joined from /status, no account needed.</p>
        </div>
      </header>
      {subscribers === null ? (
        <p className="adm-empty">{loaded ? "Subscriber counts are unavailable - is the status subscribers migration applied?" : "Loading…"}</p>
      ) : (
        <>
          <p className="adm-alerts-total">
            <strong title={number.format(subscribers.active)}>{big(subscribers.active)}</strong>
            <span>{subscribers.active === 1 ? "confirmed subscriber" : "confirmed subscribers"}</span>
          </p>
          <dl className="adm-facts">
            <div><dt>Model health</dt><dd>{number.format(subscribers.models)}</dd></div>
            <div><dt>Incident updates</dt><dd>{number.format(subscribers.incidents)}</dd></div>
            <div><dt>Not confirmed yet</dt><dd>{number.format(subscribers.pending)}</dd></div>
          </dl>
          <p className="adm-note">Model alerts send themselves: every 15 minutes the service checks each model and emails when one degrades, fails, or is back to normal. Incident emails go out when you send them from the Status page.</p>
        </>
      )}
      <footer className="adm-card-foot">
        <Link href="/admin/status" className="adm-cta">Status page tools</Link>
        <a href="/status#subscribe" target="_blank" rel="noreferrer">The sign-up form <Icon node={ArrowUpRight} /></a>
      </footer>
    </section>
  );
}
