"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { when } from "@/components/money";
import { AdminSummary } from "@/components/AdminUI";
import { AdminLoader } from "@/components/AdminLoader";
import { apiUrl } from "@/lib/api";

/*
 * Admin > People > Abuse and bans (services/api abuse.ts, migration 20261207120000; 2026-12-07).
 *
 * Accounts that look farmed, grouped by email domain and by network connection, each with the
 * reason it was flagged and the counts behind it; one click to suspend an account or a whole
 * domain for the length chosen at the top; the suspensions and blocked domains in force, each
 * with its undo; the automatic-ban switch and its thresholds; and the audit log of who did what.
 *
 * A suspension refuses everything the account would do with ADCode - free AI, promotions,
 * sponsored-card earnings, withdrawals - on the server, and ends on its own. A domain block also
 * refuses accounts made on the domain later, and its subdomains. Public mailbox providers (Gmail,
 * Outlook...) cannot be blocked, nor a domain an administrator's address is on.
 */

type Kind = "domain-burst" | "connection-burst" | "fast-start" | "earning-review" | "ad-traffic" | "disposable-email" | "verify-burst";
interface Settings {
  autoBan: boolean; autoBanHours: number; domainSignups24h: number; connectionAccounts24h: number; fastStartMinutes: number;
  verifySendsPerHour: number; newAccountsPerConnection: number; updatedAt: number | null; updatedBy: string | null;
  lastScanAt: number | null; lastScan: { expired: number; domainsExpired: number; flagged: number; autoBanned: number; at: number } | null;
}
interface Flag { uid: string; kind: Kind; reason: string; domain: string | null; connection: string | null; evidence: Record<string, number>; firstAt: number; lastAt: number; email: string | null; signedUpAt: number | null; verified: boolean; banned: boolean }
interface DomainGroup { domain: string; accounts: number; banned: number; kinds: Kind[]; lastAt: number; blocked: boolean; publicMailbox: boolean }
interface ConnectionGroup { connection: string; accounts: number; banned: number; domains: number; kinds: Kind[]; lastAt: number }
interface Ban { uid: string; email: string | null; until: number | null; reason: string; source: "admin" | "domain" | "auto"; domain: string | null; bannedBy: string; bannedByEmail: string | null; bannedAt: number }
interface Blocked { domain: string; until: number | null; reason: string; blockedBy: string; blockedByEmail: string | null; blockedAt: number; accounts: number }
interface Action { id: number; at: number; actor: string; actorEmail: string | null; action: string; subjectUid: string | null; subjectEmail: string | null; subjectDomain: string | null; reason: string | null; until: number | null; affected: number }
interface Overview { settings: Settings; totals?: { flaggedAccounts: number; unsuspended: number }; flags: Flag[]; byDomain: DomainGroup[]; byConnection: ConnectionGroup[]; bans: Ban[]; domains: Blocked[]; actions: Action[]; countedAt: number }
type SettingsDraft = Omit<Settings, "updatedAt" | "updatedBy" | "lastScanAt" | "lastScan">;

const KIND_LABEL: Record<Kind, string> = {
  "domain-burst": "Many sign-ups on one email domain",
  "connection-burst": "Many accounts on one connection",
  "fast-start": "Free AI or a promotion minutes after sign-up",
  "earning-review": "Held in the earnings review",
  "ad-traffic": "Suspicious sponsored-card claims",
  "disposable-email": "Tried to verify a throwaway inbox",
  "verify-burst": "Too many verifications from one connection",
};

/** How long a ban lasts; null is until lifted. */
export const DURATIONS: { hours: number | null; label: string }[] = [
  { hours: 1, label: "1 hour" },
  { hours: 24, label: "1 day" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "7 days" },
  { hours: 720, label: "30 days" },
  { hours: null, label: "Until lifted" },
];

const ACTION_LABEL: Record<string, string> = {
  ban: "Suspended", unban: "Lifted the suspension of", "block-domain": "Blocked the domain", "unblock-domain": "Unblocked the domain",
  dismiss: "Dismissed the flags on", "auto-ban": "Suspended automatically", expire: "Suspension ended for", "expire-domain": "Block ended for",
  settings: "Changed the settings:",
};

const SETTING_FIELDS: { key: Exclude<keyof SettingsDraft, "autoBan">; label: string; hint: string; min: number; max: number }[] = [
  { key: "domainSignups24h", label: "Sign-ups on one custom domain in a day", hint: "Public mailboxes like Gmail never count. At this many, every account on the domain is flagged.", min: 2, max: 1000 },
  { key: "connectionAccounts24h", label: "Accounts first seen on one connection in a day", hint: "Offices, campuses and mobile carriers put many people behind one address, so keep this generous.", min: 2, max: 1000 },
  { key: "fastStartMinutes", label: "Minutes after sign-up that count as a fast start", hint: "Shown, never banned for on its own: keen people do this too.", min: 1, max: 1440 },
  { key: "verifySendsPerHour", label: "Verification links one connection may ask for in an hour", hint: "Past this, the app says to try later.", min: 1, max: 1000 },
  { key: "newAccountsPerConnection", label: "New accounts one connection may verify in a day", hint: "Past this, the new account waits until tomorrow and is flagged.", min: 1, max: 1000 },
  { key: "autoBanHours", label: "How long an automatic suspension lasts, in hours", hint: "72 is three days. You can lift one early, and it stays lifted.", min: 1, max: 8760 },
];

const until = (at: number | null): string => (at === null ? "until lifted" : `until ${when(at)}`);
const evidenceText = (evidence: Record<string, number>): string => Object.entries(evidence).map(([key, value]) => `${key.replace(/([A-Z0-9]+)/g, " $1").toLowerCase()}: ${value.toLocaleString()}`).join(" · ");

export function AbuseGuard() {
  const { token } = useAuth();
  const [data, setData] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [hours, setHours] = useState<number | null>(168);
  const [reason, setReason] = useState("Fake accounts made to farm free usage");
  const [domain, setDomain] = useState("");
  const [liftWithDomain, setLiftWithDomain] = useState(true);
  const [draft, setDraft] = useState<SettingsDraft | null>(null);

  /** Raw status and body: the server's own sentence is the useful part of a refusal here. */
  const request = useCallback(async <T,>(path: string, method: "GET" | "POST" = "GET", body?: unknown): Promise<{ ok: true; value: T } | { ok: false; message: string }> => {
    // The admin panel's made-up data for building it (adminPreview.ts). Dead code in a production build.
    if (process.env["NODE_ENV"] === "development") {
      const preview = (await import("@/lib/adminFixtures")).previewResponse<T>(path, method);
      if (preview !== null) return preview.ok ? { ok: true, value: preview.value } : { ok: false, message: "No preview data for this." };
    }
    const bearer = await token();
    if (bearer === null) return { ok: false, message: "Sign in again." };
    try {
      const response = await fetch(apiUrl(path), {
        method,
        headers: { authorization: `Bearer ${bearer}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      const parsed = await response.json().catch(() => null) as (T & { message?: string; error?: string }) | null;
      if (!response.ok) return { ok: false, message: parsed?.message ?? (response.status === 403 ? "Only administrators can open this." : `The server answered ${response.status}.`) };
      return { ok: true, value: parsed as T };
    } catch {
      return { ok: false, message: "Couldn't reach the server. Check your connection." };
    }
  }, [token]);

  const load = useCallback(async () => {
    setLoading(true);
    const found = await request<Overview>("/admin/abuse");
    if (found.ok) {
      setData(found.value);
      setDraft((old) => old ?? pickSettings(found.value.settings));
      setError(null);
    } else setError(found.message);
    setLoading(false);
  }, [request]);

  useEffect(() => void load(), [load]);

  const act = async (key: string, path: string, body: unknown, done: (value: Record<string, unknown>) => string) => {
    setBusy(key);
    setNotice(null);
    const result = await request<Record<string, unknown>>(path, "POST", body);
    setBusy(null);
    if (!result.ok) { setError(result.message); return; }
    setError(null);
    setNotice(done(result.value));
    await load();
  };

  const lengthLabel = DURATIONS.find((one) => one.hours === hours)?.label.toLowerCase() ?? "the chosen time";
  const banAccounts = (uids: string[], who: string) => {
    if (uids.length === 0 || !window.confirm(`Suspend ${who} for ${lengthLabel}? They can't use free AI, promotions or earnings until it ends.`)) return;
    void act(`ban:${uids.join(",")}`, "/admin/abuse/ban", { uids, hours, reason }, (v) => `Suspended ${String(v["banned"])} ${v["banned"] === 1 ? "account" : "accounts"}${Number(v["skipped"]) > 0 ? ` (${String(v["skipped"])} skipped: administrators or already gone)` : ""}.`);
  };
  const blockDomain = (name: string) => {
    if (!window.confirm(`Block ${name} for ${lengthLabel}? Every account on it and its subdomains is suspended, and new ones are refused on their first request.`)) return;
    void act(`domain:${name}`, "/admin/abuse/domains", { domain: name, hours, reason, banAccounts: true }, (v) => `Blocked ${String(v["domain"])} and suspended ${String(v["banned"])} ${v["banned"] === 1 ? "account" : "accounts"} on it.`);
  };

  const flagsByUid = useMemo(() => {
    const out = new Map<string, Flag[]>();
    for (const flag of data?.flags ?? []) out.set(flag.uid, [...(out.get(flag.uid) ?? []), flag]);
    return out;
  }, [data]);

  if (loading && data === null) return <AdminLoader label="Loading flagged accounts" />;
  if (data === null || draft === null) return <div className="notice" data-tone="error" role="alert">{error ?? "Couldn't load the abuse guard."}</div>;

  const openAccounts = [...flagsByUid.keys()];
  const unbannedFlagged = openAccounts.filter((uid) => !(flagsByUid.get(uid) ?? []).some((flag) => flag.banned));
  const dirty = JSON.stringify(draft) !== JSON.stringify(pickSettings(data.settings));
  // The list carries at most 1,000 flags; the totals count all of them.
  const flaggedTotal = data.totals?.flaggedAccounts ?? openAccounts.length;
  const unsuspendedTotal = data.totals?.unsuspended ?? unbannedFlagged.length;

  return (
    <>
      {error !== null && <div className="notice" data-tone="error" role="alert">{error}</div>}
      {notice !== null && <div className="notice" data-tone="ok" role="status">{notice}</div>}

      <AdminSummary countedAt={data.countedAt} items={[
        { label: "Flagged accounts", value: flaggedTotal, hint: `${unsuspendedTotal} not suspended`, ...(unsuspendedTotal > 0 ? { tone: "warn" as const } : {}) },
        { label: "Suspended now", value: data.bans.length, hint: `${data.bans.filter((ban) => ban.until === null).length} until lifted` },
        { label: "Blocked domains", value: data.domains.length, hint: "New sign-ups refused" },
        { label: "Automatic bans", value: data.settings.autoBan ? "On" : "Off", hint: data.settings.lastScanAt === null ? "Not scanned yet" : `Last scan ${when(data.settings.lastScanAt)}`, ...(data.settings.autoBan ? { tone: "ok" as const } : {}) },
      ]} />

      <section className="card adm-safety-section adm-abuse-controls" aria-label="What a ban does">
        <h2>Suspend for</h2>
        <p className="muted">Every Suspend and Block button on this page uses this length and reason. The account is told the end date; the reason stays here.</p>
        <div className="adm-abuse-row">
          <div className="adm-segmented" role="radiogroup" aria-label="Suspension length">
            {DURATIONS.map((choice) => (
              <label key={String(choice.hours)} data-on={hours === choice.hours}>
                <input type="radio" name="abuse-length" checked={hours === choice.hours} onChange={() => setHours(choice.hours)} />
                {choice.label}
              </label>
            ))}
          </div>
          <label className="adm-abuse-reason">
            <span className="muted">Reason</span>
            <input value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} />
          </label>
        </div>
        <form className="adm-abuse-row" onSubmit={(event) => { event.preventDefault(); if (domain.trim() !== "") blockDomain(domain.trim().toLowerCase()); }}>
          <label className="adm-abuse-reason">
            <span className="muted">Block an email domain</span>
            <input value={domain} placeholder="example.com" autoComplete="off" spellCheck={false} onChange={(event) => setDomain(event.target.value)} />
          </label>
          <button type="submit" className="btn btn-small btn-primary" disabled={domain.trim() === "" || reason.trim() === "" || busy !== null}>Block domain and suspend its accounts</button>
        </form>
      </section>

      <section className="card adm-safety-section">
        <div className="adm-abuse-head">
          <h2>Flagged by email domain</h2>
          <button type="button" className="btn btn-small btn-outline" disabled={busy !== null} onClick={() => void act("scan", "/admin/abuse/scan", {}, (v) => {
            const scan = v["scan"] as Settings["lastScan"];
            return scan === null ? "Scanned." : `Scanned: ${scan.flagged} flags updated, ${scan.autoBanned} suspended automatically, ${scan.expired} suspensions ended.`;
          })}>Scan now</button>
        </div>
        <p className="muted">Open flags from the last 7 days. The scan also runs on its own every ten minutes.</p>
        {data.byDomain.length === 0 ? <p className="muted">Nothing flagged.</p> : (
          <table className="adm-table">
            <thead><tr><th>Domain</th><th>Accounts</th><th>Suspended</th><th>Why</th><th>Last</th><th /></tr></thead>
            <tbody>
              {data.byDomain.map((group) => (
                <tr key={group.domain}>
                  <td className="mono">{group.domain}{group.publicMailbox && <small className="muted"> public mailbox</small>}</td>
                  <td>{group.accounts.toLocaleString()}</td>
                  <td>{group.banned.toLocaleString()}</td>
                  <td className="muted">{group.kinds.map((kind) => KIND_LABEL[kind]).join(", ")}</td>
                  <td className="muted">{when(group.lastAt)}</td>
                  <td className="adm-abuse-actions">
                    {group.blocked ? <span className="adm-abuse-pill">Blocked</span> : group.publicMailbox ? (
                      <button type="button" className="btn btn-small btn-outline" disabled={busy !== null} onClick={() => banAccounts(data.flags.filter((flag) => flag.domain === group.domain && !flag.banned).map((flag) => flag.uid).filter((uid, i, all) => all.indexOf(uid) === i), `the ${group.accounts} flagged accounts on ${group.domain}`)}>Suspend these accounts</button>
                    ) : (
                      <button type="button" className="btn btn-small btn-primary" disabled={busy !== null} onClick={() => blockDomain(group.domain)}>Block domain</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>Flagged by network connection</h2>
        <p className="muted">A connection is a keyed hash of the address, never the address itself; the first characters are enough to tell them apart.</p>
        {data.byConnection.length === 0 ? <p className="muted">Nothing flagged.</p> : (
          <table className="adm-table">
            <thead><tr><th>Connection</th><th>Accounts</th><th>Suspended</th><th>Domains</th><th>Why</th><th /></tr></thead>
            <tbody>
              {data.byConnection.map((group) => {
                const uids = data.flags.filter((flag) => flag.connection === group.connection && !flag.banned).map((flag) => flag.uid).filter((uid, i, all) => all.indexOf(uid) === i);
                return (
                  <tr key={group.connection}>
                    <td className="mono">{group.connection.slice(0, 10)}</td>
                    <td>{group.accounts.toLocaleString()}</td>
                    <td>{group.banned.toLocaleString()}</td>
                    <td>{group.domains.toLocaleString()}</td>
                    <td className="muted">{group.kinds.map((kind) => KIND_LABEL[kind]).join(", ")}</td>
                    <td className="adm-abuse-actions">
                      <button type="button" className="btn btn-small btn-outline" disabled={busy !== null || uids.length === 0} onClick={() => banAccounts(uids, `${uids.length} ${uids.length === 1 ? "account" : "accounts"} on this connection`)}>Suspend {uids.length}</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        <h2>Flagged accounts</h2>
        {flaggedTotal > Math.min(openAccounts.length, 200) && (
          <p className="muted">Showing {Math.min(openAccounts.length, 200).toLocaleString()} of {flaggedTotal.toLocaleString()}, those not suspended first. Use the domain and connection rows above to act on a whole group.</p>
        )}
        {openAccounts.length === 0 ? <p className="muted">No account is flagged. New ones appear here after the next scan.</p> : (
          <div className="adm-stack-list">
            {openAccounts.slice(0, 200).map((uid) => {
              const flags = flagsByUid.get(uid) ?? [];
              const first = flags[0]!;
              return (
                <article key={uid} className="adm-row" data-banned={first.banned}>
                  <header className="adm-row-head">
                    <strong>{first.email ?? uid}</strong>
                    <a className="mono muted" href={`/admin/people?q=${encodeURIComponent(uid)}`}>{uid}</a>
                    {first.banned && <span className="adm-abuse-pill">Suspended</span>}
                  </header>
                  <ul className="adm-row-reasons">
                    {flags.map((flag) => <li key={flag.kind}>{flag.reason}{Object.keys(flag.evidence).length > 0 && <small className="muted"> · {evidenceText(flag.evidence)}</small>}</li>)}
                  </ul>
                  <p className="muted">
                    {first.signedUpAt !== null && <>Signed up {when(first.signedUpAt)} · </>}
                    {first.verified ? "Email verified" : "Email not verified"} · flagged {when(Math.min(...flags.map((flag) => flag.firstAt)))}
                  </p>
                  <div className="adm-row-actions">
                    {!first.banned && <button type="button" className="btn btn-small btn-primary" disabled={busy !== null} onClick={() => banAccounts([uid], first.email ?? uid)}>Suspend</button>}
                    {first.banned && <button type="button" className="btn btn-small btn-outline" disabled={busy !== null} onClick={() => void act(`unban:${uid}`, "/admin/abuse/unban", { uid }, () => `Lifted the suspension of ${first.email ?? uid}.`)}>Lift suspension</button>}
                    <button type="button" className="btn btn-small btn-outline" disabled={busy !== null} onClick={() => void act(`dismiss:${uid}`, "/admin/abuse/dismiss", { uid }, () => `Dismissed the flags on ${first.email ?? uid}; automatic bans leave it alone.`)}>Looks fine</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card adm-safety-section">
        <h2>Suspended now</h2>
        {data.bans.length === 0 ? <p className="muted">Nobody is suspended. A permanent ban from the Users page is listed there, not here.</p> : (
          <table className="adm-table">
            <thead><tr><th>Account</th><th>Ends</th><th>Reason</th><th>By</th><th /></tr></thead>
            <tbody>
              {data.bans.map((ban) => (
                <tr key={ban.uid}>
                  <td><a href={`/admin/people?q=${encodeURIComponent(ban.uid)}`}>{ban.email ?? ban.uid}</a></td>
                  <td className="muted">{until(ban.until)}</td>
                  <td>{ban.reason}{ban.domain !== null && <small className="muted"> · with {ban.domain}</small>}</td>
                  <td className="muted">{ban.source === "auto" ? "Automatic" : ban.bannedByEmail ?? ban.bannedBy} · {when(ban.bannedAt)}</td>
                  <td className="adm-abuse-actions">
                    <button type="button" className="btn btn-small btn-outline" disabled={busy !== null} onClick={() => void act(`unban:${ban.uid}`, "/admin/abuse/unban", { uid: ban.uid }, () => `Lifted the suspension of ${ban.email ?? ban.uid}.${ban.domain !== null && data.domains.some((d) => d.domain === ban.domain) ? ` ${ban.domain} is still blocked, so the account stays refused until you unblock it.` : ""}`)}>Lift</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <h2>Blocked email domains</h2>
        {data.domains.length === 0 ? <p className="muted">No domain is blocked.</p> : (
          <>
            <label className="adm-safety-choice" data-on={liftWithDomain}>
              <input type="checkbox" checked={liftWithDomain} onChange={(event) => setLiftWithDomain(event.target.checked)} />
              <span><strong>Unblocking also lifts the suspensions the block placed</strong><small>Leave this off to let new sign-ups in again while the accounts already suspended stay suspended.</small></span>
            </label>
            <table className="adm-table">
              <thead><tr><th>Domain</th><th>Accounts</th><th>Ends</th><th>Reason</th><th>By</th><th /></tr></thead>
              <tbody>
                {data.domains.map((block) => (
                  <tr key={block.domain}>
                    <td className="mono">{block.domain}</td>
                    <td>{block.accounts.toLocaleString()}</td>
                    <td className="muted">{until(block.until)}</td>
                    <td>{block.reason}</td>
                    <td className="muted">{block.blockedByEmail ?? block.blockedBy} · {when(block.blockedAt)}</td>
                    <td className="adm-abuse-actions">
                      <button type="button" className="btn btn-small btn-outline" disabled={busy !== null} onClick={() => {
                        if (window.confirm(`Unblock ${block.domain}?${liftWithDomain ? " Its accounts' suspensions are lifted too." : ""}`)) void act(`unblock:${block.domain}`, "/admin/abuse/domains/unblock", { domain: block.domain, liftBans: liftWithDomain }, (v) => `Unblocked ${block.domain}${liftWithDomain ? ` and lifted ${String(v["lifted"])} suspensions` : ""}.`);
                      }}>Unblock</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="card adm-safety-section">
        <h2>Automatic bans</h2>
        <label className="adm-safety-choice" data-on={draft.autoBan}>
          <input type="checkbox" checked={draft.autoBan} onChange={(event) => setDraft({ ...draft, autoBan: event.target.checked })} />
          <span>
            <strong>Suspend accounts in a sign-up burst on their own</strong>
            <small>Off by default. When on, each scan suspends accounts flagged for many sign-ups on one domain, many accounts on one connection, or too many verifications from one connection. Fast starts, earnings holds and card signals are only shown. Lifting a suspension or choosing "Looks fine" keeps that account out of automatic bans for 30 days.</small>
          </span>
        </label>
        <div className="adm-safety-rules">
          {SETTING_FIELDS.map((field) => (
            <label key={field.key} className="adm-safety-number">
              <span><strong>{field.label}</strong><small>{field.hint}</small></span>
              <input type="number" min={field.min} max={field.max} value={draft[field.key]} onChange={(event) => {
                const value = Math.round(Number(event.target.value));
                if (Number.isFinite(value) && value >= field.min && value <= field.max) setDraft({ ...draft, [field.key]: value });
              }} />
            </label>
          ))}
        </div>
        <div className="adm-row-actions">
          <button type="button" className="btn btn-small btn-primary" disabled={!dirty || busy !== null} onClick={() => void act("settings", "/admin/abuse/settings", draft, () => "Saved. The next scan uses these.")}>Save</button>
          {dirty && <button type="button" className="btn btn-small btn-outline" onClick={() => setDraft(pickSettings(data.settings))}>Undo changes</button>}
          {data.settings.updatedAt !== null && <span className="muted">Last changed {when(data.settings.updatedAt)}</span>}
        </div>
      </section>

      <section className="card adm-safety-section">
        <h2>Audit log</h2>
        {data.actions.length === 0 ? <p className="muted">Nothing yet.</p> : (
          <table className="adm-table">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>Reason</th></tr></thead>
            <tbody>
              {data.actions.map((row) => (
                <tr key={row.id}>
                  <td className="muted">{when(row.at)}</td>
                  <td>{row.actor === "system" ? "Automatic" : row.actorEmail ?? row.actor}</td>
                  <td>
                    {ACTION_LABEL[row.action] ?? row.action} {row.subjectEmail ?? row.subjectUid ?? row.subjectDomain ?? ""}
                    {(row.action === "ban" || row.action === "auto-ban" || row.action === "block-domain") && <small className="muted"> · {until(row.until)}</small>}
                    {row.action === "block-domain" && row.affected > 0 && <small className="muted"> · {row.affected} suspended</small>}
                    {row.action === "unblock-domain" && row.affected > 0 && <small className="muted"> · {row.affected} lifted</small>}
                  </td>
                  <td className="muted">{row.reason ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function pickSettings(settings: Settings): SettingsDraft {
  const { autoBan, autoBanHours, domainSignups24h, connectionAccounts24h, fastStartMinutes, verifySendsPerHour, newAccountsPerConnection } = settings;
  return { autoBan, autoBanHours, domainSignups24h, connectionAccounts24h, fastStartMinutes, verifySendsPerHour, newAccountsPerConnection };
}
