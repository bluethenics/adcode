"use client";

import { useCallback, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { RefreshStamp } from "@/components/RefreshStamp";
import { InsightProblem, Loading, StatSkeleton, TableSkeleton, type InsightFailure } from "@/components/AdminInsightsUI";
import { useCachedResource } from "@/lib/adminCache";
import { insightsFailure } from "@/lib/adminInsights";
import { EVENT_LABELS, STEP_LABELS, duration, label, percent } from "@/lib/retention";
import type { ActivationSummary, RatePoint } from "@adcode/api/src/activation.ts";
import "@/components/retention.css";

/*
 * Admin > Retention > Activation: how far new installs get, how long the first steps take,
 * which features people find and whether those who found one came back, and where installs
 * stop (GET /v1/admin/insights/activation, read from the hourly retention rollup).
 */

const DAY_CHOICES = [7, 14, 30, 60, 90] as const;
const n = (value: number): string => value.toLocaleString("en-US");

const ACTIVATION_LABELS: Readonly<Record<string, string>> = {
  ...STEP_LABELS,
  model_connected: "Connected their own model",
  agent_run: "Ran an agent",
  key: "An API key",
  local: "A model on this computer (Ollama)",
  parallel: "Run in parallel",
  "cli.claude": "Claude Code", "cli.codex": "Codex", "cli.opencode": "OpenCode", "cli.gemini": "Gemini CLI", "cli.freebuff": "Freebuff",
  desktop: "Desktop app", web: "Browser editor",
};

export function ActivationPanel() {
  const { token } = useAuth();
  const [days, setDays] = useState<number>(30);
  const [failure, setFailure] = useState<InsightFailure | null>(null);
  const load = useCallback(async (signal: AbortSignal): Promise<ActivationSummary | null> => {
    const idToken = await token();
    if (idToken === null) { setFailure({ kind: "auth", message: "Sign in again as an administrator." }); return null; }
    try {
      const response = await fetch(`/v1/admin/insights/activation?days=${days}`, { headers: { authorization: `Bearer ${idToken}` }, signal });
      if (!response.ok) { setFailure(await insightsFailure(response)); return null; }
      setFailure(null);
      return await response.json() as ActivationSummary;
    } catch {
      if (!signal.aborted) setFailure({ kind: "offline", message: "Could not reach the server. Check the connection and retry." });
      return null;
    }
  }, [days, token]);
  const cached = useCachedResource(`retention-activation:${days}`, load);
  const report = cached.value;
  return <>
    <div className="retention-controls">
      <label>New installs from the last
        <select className="select" value={days} onChange={(event) => setDays(Number(event.target.value))}>{DAY_CHOICES.map((choice) => <option key={choice} value={choice}>{choice} days</option>)}</select>
      </label>
      <RefreshStamp asOf={cached.asOf} refreshing={cached.refreshing} fromCache={cached.fromCache} onRefresh={() => void cached.refresh()} />
    </div>
    {cached.failed && failure !== null && <InsightProblem {...failure} onRetry={() => void cached.refresh()} />}
    {report === null && !cached.failed && <Loading label="Loading activation"><StatSkeleton count={4} /><TableSkeleton rows={6} columns={4} /></Loading>}
    {report !== null && <ActivationView report={report} />}
    <details className="adm-method"><summary>How these figures are counted</summary>
      <p className="lede">From editors (desktop and the browser editor) on a version that sends activation events, with Help improve ADCode on. Each event is a fixed name with a code from a fixed list - a kind of model, an agent, a feature from the feature catalogue - never prompts, keys, file names, paths or chat text. They are folded into one row per account by the hourly retention rollup, so these figures can be up to an hour behind; Rebuild figures on the Retention tab folds them now.</p>
      <p className="lede">New installs are accounts whose first launch falls in the window and that have sent activation events, so installs on older versions do not look as if they stopped at every new step. Time to a step runs from the first launch to the first time it happened. Feature use counts commands the person ran with a click or a key, by the feature each command belongs to, among everyone seen in the window. &ldquo;A week later&rdquo; compares new installs launched at least seven days ago that used a feature with those that did not: whether they were seen seven or more days after their first launch. People who explore more also stay more, so read it as a lead, not proof. &ldquo;Gone quiet&rdquo; means not seen for three days.</p>
    </details>
  </>;
}

const rate = (point: RatePoint): string => (point.eligible === 0 ? "—" : `${percent(point.retained, point.eligible)} of ${n(point.eligible)}`);

export function ActivationView({ report }: { report: ActivationSummary }) {
  const base = report.installs;
  const firstAnswer = report.timeTo.find((step) => step.step === "ai_turn_ok");
  const tiles = [
    { label: `New installs (${report.days} days)`, value: n(base) },
    { label: "Reached a working AI answer", value: percent(report.funnel.find((step) => step.step === "ai_turn_ok")?.users ?? 0, base) },
    { label: "Median time to a working answer", value: duration(firstAnswer?.medianMs ?? null) },
    { label: "Connected their own model", value: percent(report.connected.users, base) },
  ];
  return <>
    <div className="admin-tiles">{tiles.map((tile) => <div className="admin-tile" key={tile.label}><strong>{tile.value}</strong><span>{tile.label}</span></div>)}</div>
    {base === 0 && <p className="lede">No new installs on a version that sends activation events yet. They start with the first desktop release after 2.8.2.</p>}
    <p className="lede">{report.platforms.map((row) => `${n(row.users)} on the ${label(ACTIVATION_LABELS, row.code).toLowerCase()}`).join(", ") || "No platform reported yet"}; {n(report.activeUsers)} accounts on such versions were seen in the window.</p>
    <div className="retention-grid">
      <section className="website-analytics-card retention-funnel" aria-labelledby="activation-funnel">
        <h2 id="activation-funnel">How far new installs get</h2>
        <ol>{report.funnel.map((step, index) => {
          const previous = index === 0 ? base : report.funnel[index - 1]!.users;
          const lost = Math.max(0, previous - step.users);
          return <li key={step.step}>
            <div className="retention-bar-label"><span>{label(STEP_LABELS, step.step)}</span><b>{n(step.users)} <small>{percent(step.users, base)}</small></b></div>
            <div className="retention-bar" aria-hidden="true"><span style={{ width: base === 0 ? 0 : `${(step.users / base) * 100}%` }} /></div>
            {index > 0 && lost > 0 && <p className="retention-lost">−{n(lost)} ({percent(lost, previous)}) since the step before</p>}
          </li>;
        })}</ol>
      </section>
      <section className="website-analytics-card">
        <h2>Time to each first step</h2>
        <table><thead><tr><th scope="col">From first launch to</th><th scope="col">Installs</th><th scope="col">Median</th><th scope="col">Slowest quarter from</th></tr></thead>
          <tbody>{report.timeTo.map((step) => <tr key={step.step}><td>{label(ACTIVATION_LABELS, step.step)}</td><td>{n(step.users)}</td><td>{duration(step.medianMs)}</td><td>{duration(step.p75Ms)}</td></tr>)}</tbody></table>
      </section>
    </div>
    <div className="retention-grid">
      <section className="website-analytics-card">
        <h2>Own models and agents</h2>
        <table><thead><tr><th scope="col">What</th><th scope="col">New installs</th></tr></thead><tbody>
          {report.connected.byCode.map((row) => <tr key={`c-${row.code}`}><td>Connected {label(ACTIVATION_LABELS, row.code).toLowerCase()}</td><td>{n(row.users)}</td></tr>)}
          {report.connected.failed.map((row) => <tr key={`f-${row.code}`}><td>Tried {label(ACTIVATION_LABELS, row.code).toLowerCase()}, and it failed</td><td>{n(row.users)}</td></tr>)}
          {report.agents.map((row) => <tr key={`a-${row.code}`}><td>Ran an agent: {label(ACTIVATION_LABELS, row.code)}</td><td>{n(row.users)}</td></tr>)}
          {report.connected.byCode.length + report.connected.failed.length + report.agents.length === 0 && <tr><td colSpan={2}>Nothing yet.</td></tr>}
        </tbody></table>
        <p className="lede">Free AI works without connecting anything, so this is a side road, not a step everybody takes.</p>
      </section>
      <section className="website-analytics-card">
        <h2>Where new installs stop</h2>
        <table><thead><tr><th scope="col">Furthest step</th><th scope="col">Installs</th><th scope="col">Gone quiet</th><th scope="col">What went wrong for them</th></tr></thead>
          <tbody>{report.stuck.map((row) => <tr key={row.step ?? "none"}>
            <td>{row.step === null ? "No step recorded" : label(STEP_LABELS, row.step)}</td><td>{n(row.users)}</td><td>{n(row.silent)}</td>
            <td>{row.friction.length === 0 ? "—" : row.friction.map((item) => `${frictionLabel(item.key)} (${n(item.users)})`).join(", ")}</td>
          </tr>)}</tbody></table>
      </section>
    </div>
    <section className="website-analytics-card">
      <h2>Features people find</h2>
      {report.features.length === 0 ? <p className="lede">No feature use recorded yet.</p> : <table>
        <thead><tr><th scope="col">Feature</th><th scope="col">Accounts</th><th scope="col">Of active</th><th scope="col">A week later: used it</th><th scope="col">A week later: did not</th></tr></thead>
        <tbody>{report.features.map((row) => <tr key={row.feature}><td><code>{row.feature}</code></td><td>{n(row.users)}</td><td>{percent(row.users, report.activeUsers)}</td><td>{rate(row.adopters)}</td><td>{rate(row.others)}</td></tr>)}</tbody></table>}
    </section>
  </>;
}

function frictionLabel(key: string): string {
  const [name = "", code = ""] = key.split(":");
  const base = name === "connect_failed" ? "Connecting a model failed" : label(EVENT_LABELS, name);
  return code === "" ? base : `${base}: ${code.replaceAll("_", " ")}`;
}
