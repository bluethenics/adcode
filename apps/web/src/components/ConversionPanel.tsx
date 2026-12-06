"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { DailyChange } from "@/components/DailyChange";
import { RefreshStamp } from "@/components/RefreshStamp";
import { InsightProblem, Loading, StatSkeleton, TableSkeleton, type InsightFailure } from "@/components/AdminInsightsUI";
import { useCachedResource } from "@/lib/adminCache";
import { insightsFailure, rangeLabel, utcDate } from "@/lib/adminInsights";
import { percent } from "@/lib/retention";
import type { ConversionReport, ConversionRow, StepCounts } from "@adcode/api/src/websiteConversion.ts";
import "@/components/websiteAnalytics.css";
import "@/components/retention.css";

/*
 * Admin > Analytics > Conversion: from the page a visit landed on to the button it pressed, the
 * account it made and the campaign it started (GET /v1/admin/insights/conversion), and the one
 * home page choice that is cheap to test - which button leads.
 */

type Report = ConversionReport & { days: number };
const n = (value: number): string => value.toLocaleString("en-US");
const rate = (part: number, whole: number): number | null => (whole === 0 ? null : part / whole);

export function ConversionPanel() {
  const { token } = useAuth();
  const [days, setDays] = useState(30);
  const [failure, setFailure] = useState<InsightFailure | null>(null);
  const load = useCallback(async (signal: AbortSignal): Promise<Report | null> => {
    const idToken = await token();
    if (idToken === null) { setFailure({ kind: "auth", message: "Sign in again as an administrator." }); return null; }
    try {
      const response = await fetch(`/v1/admin/insights/conversion?days=${days}`, { headers: { authorization: `Bearer ${idToken}` }, signal });
      if (!response.ok) { setFailure(await insightsFailure(response)); return null; }
      setFailure(null);
      return await response.json() as Report;
    } catch {
      if (!signal.aborted) setFailure({ kind: "offline", message: "Could not reach the server. Check the connection and retry." });
      return null;
    }
  }, [days, token]);
  const cached = useCachedResource(`analytics-conversion:${days}`, load);
  const report = cached.value;

  return <>
    <div className="website-analytics-controls">
      <label>Period <select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select></label>
      <RefreshStamp asOf={cached.asOf} refreshing={cached.refreshing} fromCache={cached.fromCache} onRefresh={() => void cached.refresh()} />
    </div>
    {report !== null && <p className="insight-range">Period: <strong>{rangeLabel({ from: utcDate(report.start), to: utcDate(report.end - 1) })}</strong>, every visit counted</p>}
    {cached.failed && failure !== null && <InsightProblem {...failure} onRetry={() => void cached.refresh()} />}
    {report === null && !cached.failed && <Loading label="Loading the conversion funnel"><StatSkeleton count={4} /><TableSkeleton rows={5} columns={4} /></Loading>}
    {report !== null && <ConversionReportView report={report} />}
    <LeadButton />
    <details className="adm-method"><summary>How these figures are counted</summary>
      <p className="website-analytics-note">A visit is one analytics session of a visitor who allowed analytics; administrators, automated browsers and crawlers are left out. Its landing page and channel are those of its first page view, and its country is where Cloudflare placed the connection (two letters, never sent by the browser). Each step counts visits that reached it after landing: a main button is Open ADCode in browser, the desktop app (the button, a download, a copied install command or a link sent to a computer) or advertising (Start advertising, the media kit, the advertiser portal). Created an account and Created a campaign count only in visits that also pressed one of those buttons.</p>
      <p className="website-analytics-note">The browser editor signs people in on its own site, so what a browser visit does next - signing in, a first chat - is not part of this funnel; Retention &gt; Activation counts it, without linking it to any visit. Days are UTC. &ldquo;Yesterday&rdquo; is the last whole UTC day, compared with the day before it.</p>
    </details>
  </>;
}

export function ConversionReportView({ report }: { report: Report }) {
  const [landed, cta, account, campaign] = report.funnel;
  const change = report.dayChange;
  const tiles: { label: string; value: string; current: number | null; previous: number | null | undefined }[] = [
    { label: "Visits", value: n(landed?.visits ?? 0), current: change?.current.landed ?? null, previous: change?.previous.landed },
    { label: "Pressed a main button", value: percent(cta?.visits ?? 0, landed?.visits ?? 0), current: change === null ? null : rate(change.current.cta, change.current.landed), previous: change === null ? null : rate(change.previous.cta, change.previous.landed) },
    { label: "Created an account", value: n(account?.visits ?? 0), current: change?.current.account ?? null, previous: change?.previous.account },
    { label: "Created a campaign", value: n(campaign?.visits ?? 0), current: change?.current.campaign ?? null, previous: change?.previous.campaign },
  ];
  return <>
    <div className="admin-tiles">{tiles.map((tile) => <div className="admin-tile" key={tile.label}><strong>{tile.value}</strong><span>{tile.label}</span>
      <DailyChange current={tile.current} previous={tile.previous} unavailableReason={change === null ? "Needs two whole days in the period." : undefined} /></div>)}</div>
    {change !== null && <p className="website-analytics-note">Changes under each figure compare yesterday ({change.day}) with the day before ({change.previousDay}), UTC. Today so far: {n(report.today?.landed ?? 0)} visits, {n(report.today?.cta ?? 0)} pressed a main button.</p>}
    <div className="website-analytics-grid">
      <section className="website-analytics-card retention-funnel" aria-labelledby="conversion-funnel">
        <h2 id="conversion-funnel">Where visits drop</h2>
        <ol>{report.funnel.map((step, index) => {
          const base = report.funnel[0]?.visits ?? 0;
          const previous = index === 0 ? base : report.funnel[index - 1]!.visits;
          return <li key={step.key}>
            <div className="retention-bar-label"><span>{step.label}</span><b>{n(step.visits)} <small>{percent(step.visits, base)}</small></b></div>
            <div className="retention-bar" aria-hidden="true"><span style={{ width: base === 0 ? 0 : `${(step.visits / base) * 100}%` }} /></div>
            {index > 0 && step.lost > 0 && <p className="retention-lost">−{n(step.lost)} ({percent(step.lost, previous)}) since the step before</p>}
          </li>;
        })}</ol>
      </section>
      <section className="website-analytics-card">
        <h2>Which main button</h2>
        <table><thead><tr><th scope="col">Button</th><th scope="col">Visits that pressed it</th><th scope="col">Of all visits</th></tr></thead>
          <tbody>{report.buttonsByKind.map((row) => <tr key={row.key}><td>{row.label}</td><td>{n(row.visits)}</td><td>{percent(row.visits, landed?.visits ?? 0)}</td></tr>)}</tbody></table>
        <p className="website-analytics-note">A visit can press more than one, so these can add up to more than the visits that pressed any.</p>
      </section>
    </div>
    <ButtonsTable buttons={report.buttons} />
    <DailyTable rows={report.daily} />
    <div className="website-analytics-grid">
      <BreakdownTable title="Landing page" rows={report.landing} />
      <BreakdownTable title="Channel" rows={report.channel} />
      <BreakdownTable title="Country" rows={report.country} />
      <BreakdownTable title="Device" rows={report.device} />
    </div>
  </>;
}

const BUTTON_NAMES: Readonly<Record<string, string>> = {
  web_app_open: "Open in browser", desktop_app_click: "Get the desktop app", download_click: "Download", install_copy: "Copied install command",
  send_to_desktop: "Sent to a computer", advertise_click: "Advertise",
};

/** Every button by its place, so the two lead variants (`hero` and `hero-desktop-first`) can be compared. */
function ButtonsTable({ buttons }: { buttons: Report["buttons"] }) {
  return <section className="website-analytics-card">
    <h2>Buttons, by place on the page</h2>
    {buttons.length === 0 ? <p className="website-analytics-note">No button presses in this period.</p> : <table>
      <thead><tr><th scope="col">Button</th><th scope="col">Place</th><th scope="col">Visits</th></tr></thead>
      <tbody>{buttons.map((row) => {
        const [name = "", place = ""] = row.label.split(":");
        return <tr key={row.label}><td>{BUTTON_NAMES[name] ?? name}</td><td>{place === "" ? "elsewhere" : place.replaceAll("-", " ")}</td><td>{n(row.sessions)}</td></tr>;
      })}</tbody></table>}
    <p className="website-analytics-note">&ldquo;desktop first&rdquo; places were pressed while the home page led with the desktop app; the rest while it led with the browser (the default).</p>
  </section>;
}

function DailyTable({ rows }: { rows: readonly ConversionRow[] }) {
  const recent = [...rows].reverse().slice(0, 14);
  return <section className="website-analytics-card">
    <h2>Day by day</h2>
    <table><thead><tr><th scope="col">Day (UTC)</th><th scope="col">Visits</th><th scope="col">Pressed a button</th><th scope="col">Accounts</th><th scope="col">Campaigns</th></tr></thead>
      <tbody>{recent.map((row) => <tr key={row.label}><td>{row.label}</td><td>{n(row.landed)}</td><td>{n(row.cta)} <small>{percent(row.cta, row.landed)}</small></td><td>{n(row.account)}</td><td>{n(row.campaign)}</td></tr>)}</tbody></table>
  </section>;
}

function BreakdownTable({ title, rows }: { title: string; rows: readonly (ConversionRow & StepCounts)[] }) {
  return <section className="website-analytics-card">
    <h2>By {title.toLowerCase()}</h2>
    {rows.length === 0 ? <p className="website-analytics-note">No visits in this period.</p> : <table>
      <thead><tr><th scope="col">{title}</th><th scope="col">Visits</th><th scope="col">Pressed a button</th><th scope="col">Browser</th><th scope="col">Desktop</th><th scope="col">Advertise</th><th scope="col">Accounts</th><th scope="col">Campaigns</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.label}><td>{row.label}</td><td>{n(row.landed)}</td><td>{percent(row.cta, row.landed)}</td><td>{n(row.browser)}</td><td>{n(row.desktop)}</td><td>{n(row.advertise)}</td><td>{n(row.account)}</td><td>{n(row.campaign)}</td></tr>)}</tbody></table>}
  </section>;
}

/** The home page's lead button (GET/PUT /v1/admin/site-home). The site picks a change up within a minute or two. */
function LeadButton() {
  const { token } = useAuth();
  const [home, setHome] = useState<{ heroLead: "browser" | "desktop"; updatedAt: number | null } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const idToken = await token();
      const response = await fetch("/v1/admin/site-home", { headers: { authorization: `Bearer ${idToken ?? ""}` } }).catch(() => null);
      if (alive && response?.ok) setHome(((await response.json()) as { home: { heroLead: "browser" | "desktop"; updatedAt: number | null } }).home);
    })();
    return () => { alive = false; };
  }, [token]);
  const save = async (heroLead: "browser" | "desktop"): Promise<void> => {
    setSaving(true); setMessage(null);
    const idToken = await token();
    const response = await fetch("/v1/admin/site-home", { method: "PUT", headers: { authorization: `Bearer ${idToken ?? ""}`, "content-type": "application/json" }, body: JSON.stringify({ heroLead }) }).catch(() => null);
    if (response?.ok) { setHome(((await response.json()) as { home: { heroLead: "browser" | "desktop"; updatedAt: number | null } }).home); setMessage("Saved. The home page shows it within two minutes."); }
    else setMessage(response === null ? "Could not reach the server." : ((await response.json().catch(() => ({}))) as { error?: string }).error ?? "Not saved.");
    setSaving(false);
  };
  return <section className="website-analytics-card" aria-labelledby="lead-button">
    <h2 id="lead-button">Home page: which button leads</h2>
    <p className="website-analytics-note">The home page has two ways in. The one that leads is first and filled, the other beside it in outline. Nothing else on the page changes. Presses are recorded with the lead they were shown under, so the table of buttons by place compares the two.</p>
    {home === null ? <p className="website-analytics-note">Loading the current choice…</p> : <fieldset className="lead-choice" disabled={saving}>
      <legend className="sr-only">Lead button</legend>
      {([["browser", "Open ADCode in browser (the live page)"], ["desktop", "Get the desktop app"]] as const).map(([value, text]) =>
        <label key={value}><input type="radio" name="hero-lead" checked={home.heroLead === value} onChange={() => void save(value)} /> {text}</label>)}
    </fieldset>}
    {home?.updatedAt != null && <p className="website-analytics-note">Last changed {new Date(home.updatedAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</p>}
    {message !== null && <p className="website-analytics-note" role="status">{message}</p>}
  </section>;
}
