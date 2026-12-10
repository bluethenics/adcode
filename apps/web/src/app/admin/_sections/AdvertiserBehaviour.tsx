"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { money } from "@/components/money";
import { AdminSummary } from "@/components/AdminUI";
import { AdminLoader } from "@/components/AdminLoader";
import { apiFetch, MESSAGES } from "@/lib/api";

/**
 * Admin > Money > Advertiser behaviour (services/api/src/advertiserBehaviour.ts): how far new
 * advertisers get, where most of them stop, what they chose, and what they changed afterwards.
 */
interface Behaviour {
  days: number;
  countedAt: number;
  funnel: { step: string; label: string; advertisers: number; medianHours: number | null }[];
  dropOff: { step: string; label: string; lost: number; share: number } | null;
  checkouts: { opened: number; paid: number; abandonedMicros: string; paidMicros: string };
  decisions: { campaigns: number; medianCpmMicros: string | null; medianBudgetMicros: string | null; medianTags: number | null; untargeted: number };
  changes: Record<"campaign-paused" | "campaign-resumed" | "campaign-ended" | "budget-moved", number>;
  stopReasons: { reason: string; label: string; count: number }[];
  stopsWithoutReason: number;
}

const WINDOWS = [
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "A year" },
] as const;

const hours = (value: number | null): string => {
  if (value === null) return "—";
  if (value < 1) return "under an hour";
  if (value < 48) return `${Math.round(value)} h`;
  return `${Math.round(value / 24)} days`;
};
const percent = (part: number, whole: number): string => (whole === 0 ? "—" : `${Math.round((part / whole) * 100)}%`);

export function AdvertiserBehaviour() {
  const { token } = useAuth();
  const [days, setDays] = useState<number>(90);
  const [data, setData] = useState<Behaviour | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const found = await apiFetch<Behaviour>({ path: `/admin/advertiser-behaviour?days=${days}`, token: await token() });
    if (found.ok) setData(found.value);
    // The route answers 503 until migration 20261206150000 has run.
    else setError(found.error === "provider-unavailable" ? "Not counted yet: the advertiser events migration (20261206150000) has not run." : MESSAGES[found.error]);
    setLoading(false);
  }, [days, token]);

  useEffect(() => void load(), [load]);

  const opened = data?.funnel[0]?.advertisers ?? 0;
  const stops = data === null ? 0 : data.changes["campaign-paused"] + data.changes["campaign-ended"];

  return (
    <>
      <div className="adm-behaviour-head">
        <p className="muted">Advertisers who opened an account in the window, and what they have done since.</p>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <div className="adm-segmented" role="radiogroup" aria-label="Window">
            {WINDOWS.map((window) => (
              <label key={window.days} data-on={days === window.days}>
                <input type="radio" name="behaviour-window" checked={days === window.days} onChange={() => setDays(window.days)} />
                {window.label}
              </label>
            ))}
          </div>
          <button type="button" className="btn btn-small btn-outline" onClick={() => void load()} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {error !== null && <div className="notice" data-tone="error" role="alert">{error} <button type="button" className="btn btn-small btn-outline" onClick={() => void load()}>Retry</button></div>}

      {loading && data === null ? (
        <AdminLoader label="Counting advertiser behaviour" />
      ) : data !== null && (
        <>
          <AdminSummary countedAt={data.countedAt} items={[
            { label: "New advertisers", value: opened, hint: `in the last ${data.days} days` },
            { label: "Paid", value: percent(data.funnel.find((step) => step.step === "paid")?.advertisers ?? 0, opened), hint: "of them, at least once" },
            { label: "Biggest drop", value: data.dropOff === null ? "—" : `${Math.round(data.dropOff.share * 100)}%`, hint: data.dropOff === null ? "No step lost anyone" : `lost before “${data.dropOff.label}”`, ...(data.dropOff !== null && data.dropOff.share >= 0.5 ? { tone: "warn" as const } : {}) },
            { label: "Checkouts left unpaid", value: <span className="money">{money(data.checkouts.abandonedMicros)}</span>, hint: `${data.checkouts.opened - data.checkouts.paid} of ${data.checkouts.opened} opened` },
          ]} />

          <section className="card adm-safety-section">
            <h2>How far they get</h2>
            <ol className="adm-funnel">
              {data.funnel.map((step) => (
                <li key={step.step} data-drop={data.dropOff?.step === step.step || undefined}>
                  <span className="adm-funnel-label">{step.label}</span>
                  <span className="adm-funnel-bar" aria-hidden="true"><i style={{ width: opened === 0 ? 0 : `${(step.advertisers / opened) * 100}%` }} /></span>
                  <span className="adm-funnel-count">{step.advertisers} <small>{percent(step.advertisers, opened)}</small></span>
                  <span className="adm-funnel-time">{step.step === "opened" ? "" : hours(step.medianHours)}</span>
                </li>
              ))}
            </ol>
            <p className="muted">The last column is the median time from opening the account to that step, where the tables keep a time. Cards keep none.</p>
          </section>

          <section className="card adm-safety-section">
            <h2>What they chose</h2>
            <table className="adm-table">
              <tbody>
                <tr><th scope="row">Campaigns built</th><td>{data.decisions.campaigns}</td></tr>
                <tr><th scope="row">Median rate</th><td>{data.decisions.medianCpmMicros === null ? "—" : <><span className="money">{money(data.decisions.medianCpmMicros)}</span> per 1,000 views</>}</td></tr>
                <tr><th scope="row">Median budget</th><td>{data.decisions.medianBudgetMicros === null ? "—" : <span className="money">{money(data.decisions.medianBudgetMicros)}</span>}</td></tr>
                <tr><th scope="row">Median targets</th><td>{data.decisions.medianTags ?? "—"}</td></tr>
                <tr><th scope="row">Shown to everyone (no target)</th><td>{data.decisions.untargeted}</td></tr>
                <tr><th scope="row">Paid in all</th><td><span className="money">{money(data.checkouts.paidMicros)}</span> over {data.checkouts.paid} payments</td></tr>
              </tbody>
            </table>
          </section>

          <section className="card adm-safety-section">
            <h2>What they changed</h2>
            <table className="adm-table">
              <tbody>
                <tr><th scope="row">Paused a campaign</th><td>{data.changes["campaign-paused"]}</td></tr>
                <tr><th scope="row">Set one live again</th><td>{data.changes["campaign-resumed"]}</td></tr>
                <tr><th scope="row">Ended one</th><td>{data.changes["campaign-ended"]}</td></tr>
                <tr><th scope="row">Moved budget</th><td>{data.changes["budget-moved"]}</td></tr>
              </tbody>
            </table>
            <h3>Why they stopped</h3>
            {stops === 0 ? (
              <p className="muted">No campaign was paused or ended in the window.</p>
            ) : (
              <table className="adm-table">
                <tbody>
                  {data.stopReasons.map((row) => <tr key={row.reason}><th scope="row">{row.label}</th><td>{row.count} <small className="muted">{percent(row.count, stops)}</small></td></tr>)}
                  <tr><th scope="row">No reason given</th><td>{data.stopsWithoutReason} <small className="muted">{percent(data.stopsWithoutReason, stops)}</small></td></tr>
                </tbody>
              </table>
            )}
            <p className="muted">Changes are counted from 6 December 2026, when ADCode started keeping them. The funnel covers every advertiser.</p>
          </section>
        </>
      )}
    </>
  );
}
