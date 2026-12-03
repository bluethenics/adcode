"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { when } from "@/components/money";
import { apiFetch, MESSAGES } from "@/lib/api";
import type { LifecycleKind } from "@adcode/api/src/lifecycleKinds.ts";

/*
 * Admin > Email campaigns: the automatic emails (services/api lifecycleEmails.ts).
 *
 * Twenty-four messages the database sends when something happens on an account: the
 * call-backs to advertisers who never launched, payment problems, a card in review, rejected
 * or live, budgets at 80% and spent, and plan renewals. Each one has a switch and its last
 * 30 days here, a preview drawn in this page, and a test send to the administrator.
 */

interface KindRow {
  kind: LifecycleKind;
  category: "account" | "updates";
  audience: "advertiser" | "member";
  label: string;
  when: string;
  enabled: boolean;
  pending: number;
  sent30d: number;
  delivered30d: number;
  failed30d: number;
  lastSentAt: number | null;
}
interface Overview { kinds: KindRow[]; backfill: number }

const number = new Intl.NumberFormat("en-US");

export function LifecycleEmails() {
  const { token } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ kind: LifecycleKind; subject: string; html: string } | null>(null);
  const [confirmBackfill, setConfirmBackfill] = useState(false);

  const load = useCallback(async () => {
    const found = await apiFetch<Overview>({ path: "/admin/lifecycle-emails", token: await token() });
    if (found.ok) setData(found.value);
    else setError(MESSAGES[found.error]);
  }, [token]);
  useEffect(() => void load(), [load]);

  const toggle = async (row: KindRow) => {
    setBusy(row.kind); setNotice(null); setError(null);
    const result = await apiFetch<Overview>({ path: "/admin/lifecycle-emails", token: await token(), method: "POST", body: { kind: row.kind, enabled: !row.enabled } });
    setBusy(null);
    if (result.ok) { setData(result.value); setNotice(`${row.label} is ${row.enabled ? "off. Anything queued for it was cancelled." : "on."}`); }
    else setError(MESSAGES[result.error]);
  };

  const test = async (row: KindRow) => {
    setBusy(`test:${row.kind}`); setNotice(null); setError(null);
    const result = await apiFetch<{ sent: boolean; to: string }>({ path: "/admin/lifecycle-emails/test", token: await token(), method: "POST", body: { kind: row.kind } });
    setBusy(null);
    if (result.ok) setNotice(`A test of "${row.label}" is on its way to ${result.value.to}.`);
    else setError(MESSAGES[result.error]);
  };

  const show = async (row: KindRow) => {
    setBusy(`preview:${row.kind}`);
    try {
      // The email renderer loads only when a preview is asked for.
      const { renderLifecycleSample } = await import("@/emails/Lifecycle");
      const mail = await renderLifecycleSample(row.kind, window.location.origin.startsWith("https:") ? window.location.origin : "https://adcode.bluethenics.com", "ADCode by Bluethenics mailing address");
      setPreview({ kind: row.kind, subject: mail.subject, html: mail.html });
    } catch {
      setError("Couldn't draw that preview. Send a test instead.");
    }
    setBusy(null);
  };

  const backfill = async () => {
    setBusy("backfill"); setNotice(null); setError(null);
    const result = await apiFetch<Overview & { queued: number }>({ path: "/admin/lifecycle-emails/backfill", token: await token(), method: "POST", body: {} });
    setBusy(null); setConfirmBackfill(false);
    if (result.ok) { setData(result.value); setNotice(`${number.format(result.value.queued)} call-backs queued. They go out with the daily email budget, oldest sign-ups first.`); }
    else setError(MESSAGES[result.error]);
  };

  if (data === null) return error === null ? null : <div className="notice" data-tone="error" role="alert">{error}</div>;

  const groups: { title: string; rows: KindRow[] }[] = [
    { title: "Advertisers: call-backs and results", rows: data.kinds.filter((row) => row.audience === "advertiser" && row.category === "updates") },
    { title: "Advertisers: payments and campaigns", rows: data.kinds.filter((row) => row.audience === "advertiser" && row.category === "account") },
    { title: "Plans", rows: data.kinds.filter((row) => row.audience === "member") },
  ];
  const sent = data.kinds.reduce((sum, row) => sum + row.sent30d, 0);
  const on = data.kinds.filter((row) => row.enabled).length;

  return (
    <section className="card adm-life">
      {error !== null && <div className="notice" data-tone="error" role="alert">{error}</div>}
      {notice !== null && <div className="notice" data-tone="success" role="status">{notice}</div>}
      <header className="adm-life-head">
        <div>
          <h2>Automatic emails</h2>
          <p className="muted">
            Sent by the database when something happens on an account, checked again just before sending, and never about
            anything from before they were switched on. <strong>Service</strong> emails go out like receipts.{" "}
            <strong>Updates</strong> wait for the sending switch, share the daily budget, leave two days between emails to one
            person, and carry a one-click unsubscribe.
          </p>
        </div>
        <dl className="adm-life-sum">
          <div><dt>On</dt><dd>{on} of {data.kinds.length}</dd></div>
          <div><dt>Sent, 30 days</dt><dd>{number.format(sent)}</dd></div>
        </dl>
      </header>

      {data.backfill > 0 && (
        <div className="adm-life-backfill">
          <p>
            <strong>{number.format(data.backfill)} advertisers</strong> opened an account before these emails existed and never launched.
            They won&apos;t hear from us unless you choose to send them one call-back (the day 4 email).
          </p>
          {confirmBackfill ? (
            <span className="adm-row-actions">
              <button type="button" className="btn btn-small btn-primary" disabled={busy === "backfill"} onClick={() => void backfill()}>{busy === "backfill" ? "Queuing" : `Send to ${number.format(data.backfill)}`}</button>
              <button type="button" className="btn btn-small btn-outline" onClick={() => setConfirmBackfill(false)}>Cancel</button>
            </span>
          ) : (
            <button type="button" className="btn btn-small btn-outline" onClick={() => setConfirmBackfill(true)}>Invite them back</button>
          )}
        </div>
      )}

      {groups.map((group) => (
        <div key={group.title} className="adm-life-group">
          <h3>{group.title}</h3>
          <ul className="adm-life-list">
            {group.rows.map((row) => (
              <li key={row.kind} data-off={row.enabled ? undefined : "true"}>
                <label className="adm-life-switch" title={row.enabled ? "On" : "Off"}>
                  <input type="checkbox" checked={row.enabled} disabled={busy === row.kind} onChange={() => void toggle(row)} />
                  <span className="sr-only">{row.label} {row.enabled ? "on" : "off"}</span>
                </label>
                <div className="adm-life-what">
                  <strong>{row.label}</strong>
                  <span className="adm-life-tag" data-category={row.category}>{row.category === "account" ? "Service" : "Update"}</span>
                  <p>{row.when}</p>
                </div>
                <dl className="adm-life-counts">
                  <div><dt>Queued</dt><dd>{number.format(row.pending)}</dd></div>
                  <div><dt>Sent</dt><dd>{number.format(row.sent30d)}</dd></div>
                  <div><dt>Delivered</dt><dd>{number.format(row.delivered30d)}</dd></div>
                  {row.failed30d > 0 && <div data-tone="bad"><dt>Failed</dt><dd>{number.format(row.failed30d)}</dd></div>}
                </dl>
                <div className="adm-life-actions">
                  <button type="button" className="btn btn-small btn-ghost" disabled={busy === `preview:${row.kind}`} onClick={() => void show(row)}>Preview</button>
                  <button type="button" className="btn btn-small btn-outline" disabled={busy === `test:${row.kind}`} onClick={() => void test(row)}>{busy === `test:${row.kind}` ? "Sending" : "Send me a test"}</button>
                  {row.lastSentAt !== null && <span className="muted">Last {when(row.lastSentAt)}</span>}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}

      {preview !== null && (
        <div className="adm-life-preview" role="dialog" aria-modal="true" aria-label={`Preview: ${preview.subject}`} onClick={() => setPreview(null)}>
          <div className="adm-life-sheet" onClick={(event) => event.stopPropagation()}>
            <header>
              <div><span className="muted">Subject</span><strong>{preview.subject}</strong></div>
              <button type="button" className="btn btn-small btn-outline" onClick={() => setPreview(null)}>Close</button>
            </header>
            <iframe title={preview.subject} srcDoc={preview.html} sandbox="" />
          </div>
        </div>
      )}
    </section>
  );
}
