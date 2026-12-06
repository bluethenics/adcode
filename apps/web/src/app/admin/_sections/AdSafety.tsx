"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { money, when } from "@/components/money";
import { AdminSummary } from "@/components/AdminUI";
import { AdminLoader } from "@/components/AdminLoader";
import { apiFetch, MESSAGES } from "@/lib/api";

/*
 * Admin > Ads > Ad safety (services/api adSafety.ts, adIntegrity.ts; 2026-11-26).
 *
 * Everything an administrator needs when an ad partner complains, or a new advertiser turns
 * up, on one page:
 *  - who may advertise without a look first, and whether cards pay unverified accounts;
 *  - every ad network's circuit breaker: Pause stops a network serving and paying at once,
 *    Resume starts it again. The integrity guards open one on their own when traffic looks
 *    automated, and only a person closes it;
 *  - the alerts behind those pauses;
 *  - earnings held while a partner reviews them, released one account at a time or all at once;
 *  - card proof and traffic rules (services/api adTraffic.ts, 2026-12-06): what they saw in the
 *    last day and week, and whether each only counts or also refuses;
 *  - the four places in the desktop app a due card may appear (services/api adPlaces.ts,
 *    2026-12-06): a switch each, for everyone, and the views and clicks the app reported there.
 */

type CreativeReview = "auto" | "new-advertisers" | "all";
type TrafficMode = "off" | "log" | "enforce";
interface TrafficSettings { cardProof: TrafficMode; trafficRules: TrafficMode; sharedNetworkAccounts: number }
interface TrafficSummary {
  bySignal: Record<string, { last1d: number; last7d: number; enforced7d: number }>;
  topAccounts: { uid: string; signals: number; last: number; kinds: string[] }[];
  checked1d: number;
  countedAt: number;
}
type AdPlace = "new-chat" | "running-now" | "sidebar" | "terminal";
interface PlaceFigures { placement: AdPlace; views1d: number; views7d: number; clicks7d: number; accounts7d: number }
interface PlaceSummary { places: PlaceFigures[]; countedAt: number }
interface Settings { creativeReview: CreativeReview; cardsNeedVerifiedEmail: boolean; traffic?: TrafficSettings; placesOff?: AdPlace[]; updatedAt: number | null; updatedBy: string | null }
type Draft = { creativeReview: CreativeReview; cardsNeedVerifiedEmail: boolean; traffic: TrafficSettings; placesOff: AdPlace[] };
interface Breaker { network: string; open: boolean; reason: string | null; openedAt: number | null }
interface Alert { id: number; network: string; reason: string; details: Record<string, unknown>; at: number }
interface Network { id: string; name: string; provider: string; enabled: boolean }
interface Hold { uid: string; reason: string; heldMicros: string; sourceMicros: string; alreadySpentMicros: string; placedAt: number; placedBy: string; note: string | null }
interface Holds { holds: Hold[]; accounts: number; heldMicros: string }
interface Safety { settings: Settings; breakers: Breaker[]; alerts: Alert[]; networks: Network[]; holds: Holds | null; traffic?: TrafficSummary | null; places?: PlaceSummary | null }

const DEFAULT_TRAFFIC: TrafficSettings = { cardProof: "log", trafficRules: "log", sharedNetworkAccounts: 3 };

const MODES: { id: TrafficMode; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "log", label: "Count only" },
  { id: "enforce", label: "Refuse" },
];

/** Signals in the order a person reads them, with plain words (services/api adTraffic.ts SIGNAL_LABEL). */
const SIGNALS: { id: string; label: string; rule: keyof Pick<TrafficSettings, "cardProof" | "trafficRules"> }[] = [
  { id: "unproven", label: "Card ADCode never served", rule: "cardProof" },
  { id: "other-network", label: "Card served to another connection", rule: "cardProof" },
  { id: "automation", label: "Headless or driven browser", rule: "trafficRules" },
  { id: "hosting", label: "Hosting or cloud network", rule: "trafficRules" },
  { id: "shared-network", label: "Too many accounts on one connection", rule: "trafficRules" },
];

/** The desktop's places, in the order the app's own code lists them (apps/desktop shared/api.ts AD_PLACEMENTS). */
const PLACES: { id: AdPlace; label: string; hint: string }[] = [
  { id: "new-chat", label: "New chat", hint: "Under the welcome of a chat the person just opened." },
  { id: "running-now", label: "Running now box", hint: "Inside the top-right box of chats at work, when it is opened." },
  { id: "sidebar", label: "Vibe sidebar footer", hint: "At the foot of the Vibe sidebar." },
  { id: "terminal", label: "After a long terminal command", hint: "When a command that ran a while finishes. The most in the way, so it waits 30 minutes between cards." },
];

const draftOf = (settings: Settings): Draft => ({ creativeReview: settings.creativeReview, cardsNeedVerifiedEmail: settings.cardsNeedVerifiedEmail, traffic: settings.traffic ?? DEFAULT_TRAFFIC, placesOff: PLACES.map((place) => place.id).filter((id) => settings.placesOff?.includes(id)) });

const REVIEW_CHOICES: { id: CreativeReview; label: string; hint: string }[] = [
  { id: "new-advertisers", label: "Review a new advertiser's first ads", hint: "Recommended. Cards from an advertiser with none approved yet wait in Creatives; once one is approved, their next cards go live by themselves." },
  { id: "all", label: "Review every new ad", hint: "Every card waits in Creatives until you approve it. Safest, and the most work." },
  { id: "auto", label: "Approve automatically", hint: "Cards go live the moment they are submitted, as before 2.7.0. Only the automatic checks on links and images stand in the way." },
];

const REASONS: Record<string, string> = {
  manual: "Paused by an administrator",
  "repeat-ratio": "Many claims on a 30-second timer",
  "conversation-breaches": "Too many cards per conversation",
  "country-spike": "Machine-speed claims from one country",
};

const reasonLabel = (reason: string | null): string => (reason === null ? "" : REASONS[reason] ?? reason);

export function AdSafety() {
  const { token } = useAuth();
  const [data, setData] = useState<Safety | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [countedAt, setCountedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const found = await apiFetch<Safety>({ path: "/admin/ad-safety", token: await token() });
    if (found.ok) {
      setCountedAt(Date.now());
      setData(found.value);
      setDraft(draftOf(found.value.settings));
    } else setError(MESSAGES[found.error]);
    setLoading(false);
  }, [token]);

  useEffect(() => void load(), [load]);

  const call = async (key: string, path: string, method: "POST", body: unknown, done: string) => {
    setBusy(key);
    setNotice(null);
    const result = await apiFetch<unknown>({ path, token: await token(), method, body });
    setBusy(null);
    if (result.ok) { setNotice(done); await load(); }
    else setError(MESSAGES[result.error]);
  };

  if (loading) return <AdminLoader label="Loading ad safety" />;
  if (data === null || draft === null) return <div className="notice" data-tone="error" role="alert">{error ?? "Ad safety could not be loaded."}</div>;

  const chatNetworks = data.networks.filter((network) => network.provider === "zeekend" || network.provider === "imprezia");
  const ids = [...new Set([...chatNetworks.map((network) => network.id), ...data.breakers.map((breaker) => breaker.network)])];
  const breakerFor = (id: string) => data.breakers.find((breaker) => breaker.network === id && breaker.open);
  const paused = ids.filter((id) => breakerFor(id) !== undefined).length;
  const dayAgo = Date.now() - 86_400_000;
  const recentAlerts = data.alerts.filter((alert) => alert.at >= dayAgo).length;
  const saved = draftOf(data.settings);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const traffic = data.traffic ?? null;
  const places = data.places ?? null;
  const placesChanged = JSON.stringify(draft.placesOff) !== JSON.stringify(saved.placesOff);
  // Sent only when changed, so the other switches still save on a database without migration 20261206170000.
  const { placesOff: _placesOff, ...withoutPlaces } = draft;
  const body = placesChanged ? draft : withoutPlaces;
  const flagged1d = traffic === null ? 0 : Object.values(traffic.bySignal).reduce((total, one) => total + one.last1d, 0);

  return (
    <>
      {error !== null && <div className="notice" data-tone="error" role="alert">{error}</div>}
      {notice !== null && <div className="notice" data-tone="success" role="status">{notice}</div>}

      <AdminSummary countedAt={countedAt} items={[
        { label: "Networks paused", value: paused, hint: `of ${ids.length}`, ...(paused > 0 ? { tone: "warn" as const } : {}) },
        { label: "Alerts, last day", value: recentAlerts, hint: "From the integrity guards", ...(recentAlerts > 0 ? { tone: "warn" as const } : {}) },
        { label: "Suspicious claims, last day", value: traffic === null ? "-" : flagged1d.toLocaleString(), hint: traffic === null ? "Run migration 20261206120000 to count them" : `of ${traffic.checked1d.toLocaleString()} card claims checked`, ...(flagged1d > 0 ? { tone: "warn" as const } : {}) },
        { label: "Earnings held", value: data.holds === null ? "-" : <span className="money">{money(data.holds.heldMicros)}</span>, hint: data.holds === null ? "Holds are not set up on this database" : `${data.holds.accounts.toLocaleString()} ${data.holds.accounts === 1 ? "account" : "accounts"}` },
      ]} />

      <section className="card adm-safety-section">
        <h2>New advertisers</h2>
        <p className="muted">Who may put an ad in front of developers before a person has looked at it. Waiting cards are in <a href="/admin/review">Creatives</a>.</p>
        <div className="adm-safety-choices" role="radiogroup" aria-label="Review new ads">
          {REVIEW_CHOICES.map((choice) => (
            <label key={choice.id} className="adm-safety-choice" data-on={draft.creativeReview === choice.id}>
              <input type="radio" name="creative-review" checked={draft.creativeReview === choice.id} onChange={() => setDraft({ ...draft, creativeReview: choice.id })} />
              <span><strong>{choice.label}</strong><small>{choice.hint}</small></span>
            </label>
          ))}
        </div>
        <h2>Who sponsored cards pay</h2>
        <label className="adm-safety-choice" data-on={draft.cardsNeedVerifiedEmail}>
          <input type="checkbox" checked={draft.cardsNeedVerifiedEmail} onChange={(event) => setDraft({ ...draft, cardsNeedVerifiedEmail: event.target.checked })} />
          <span>
            <strong>Only accounts with a verified email</strong>
            <small>Recommended. Anonymous accounts cost nothing to make, so paying them invites farms of fake accounts. Unverified people still see cards; they are told to confirm their email to earn.</small>
          </span>
        </label>
        <h2>Card proof and traffic rules</h2>
        <p className="muted">Checked on the server for every card a person claims. "Count only" pays the card and counts what the rule would have refused, so you can see a rule's effect for a week before turning it to "Refuse".</p>
        <div className="adm-safety-rules">
          <TrafficRule
            title="Card proof"
            hint="A card pays only when ADCode's own Imprezia relay served it in the last 30 minutes, to the same connection that claims it. Stops made-up and harvested card ids."
            value={draft.traffic.cardProof}
            onChange={(cardProof) => setDraft({ ...draft, traffic: { ...draft.traffic, cardProof } })}
          />
          <TrafficRule
            title="Traffic rules"
            hint="Headless or script-driven browsers, claims from hosting and cloud networks, and too many accounts earning from one connection. Refusing a crowded connection also puts the new account in Earnings review."
            value={draft.traffic.trafficRules}
            onChange={(trafficRules) => setDraft({ ...draft, traffic: { ...draft.traffic, trafficRules } })}
          />
          <label className="adm-safety-number">
            <span><strong>Accounts one connection may earn on, per day</strong><small>Counted on the exact address (IPv6: its /64). Offices and shared homes may need more.</small></span>
            <input type="number" min={1} max={50} value={draft.traffic.sharedNetworkAccounts} onChange={(event) => {
              const value = Math.round(Number(event.target.value));
              if (Number.isFinite(value) && value >= 1 && value <= 50) setDraft({ ...draft, traffic: { ...draft.traffic, sharedNetworkAccounts: value } });
            }} />
          </label>
        </div>
        <h2>Places in the app</h2>
        <p className="muted">Where in the desktop app a card that is already due may appear instead of the corner. A place never adds cards: each person's frequency, daily cap and quiet times still decide how often. Turning one off takes effect for everyone within about 20 minutes; apps from before 2.9.0 have no places and ignore this.</p>
        <table className="adm-table adm-safety-places">
          <thead><tr><th>Place</th><th>Shown</th><th>Views, last day</th><th>Views, 7 days</th><th>Clicks, 7 days</th><th>Accounts, 7 days</th></tr></thead>
          <tbody>
            {PLACES.map((place) => {
              const on = !draft.placesOff.includes(place.id);
              const seen = places?.places.find((one) => one.placement === place.id);
              return (
                <tr key={place.id}>
                  <td><strong>{place.label}</strong><br /><small className="muted">{place.hint}</small></td>
                  <td>
                    <label className="adm-safety-place-switch">
                      <input type="checkbox" checked={on} aria-label={`Show cards in ${place.label}`} onChange={(event) => setDraft({ ...draft, placesOff: PLACES.map((one) => one.id).filter((id) => id === place.id ? !event.target.checked : draft.placesOff.includes(id)) })} />
                      {on ? "On" : "Off"}
                    </label>
                  </td>
                  <td>{seen === undefined ? "-" : seen.views1d.toLocaleString()}</td>
                  <td>{seen === undefined ? "-" : seen.views7d.toLocaleString()}</td>
                  <td>{seen === undefined ? "-" : seen.clicks7d.toLocaleString()}</td>
                  <td>{seen === undefined ? "-" : seen.accounts7d.toLocaleString()}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted">{places === null ? "Not counted on this database yet. Run migration 20261206170000_ad_places.sql; until then every place stays on and nothing is counted." : `As reported by the app, counted ${when(places.countedAt)}. What a place showed, not what it paid: payment follows the usual card rules.`}</p>
        <div className="adm-row-actions">
          <button type="button" className="btn btn-small btn-primary" disabled={!dirty || busy === "settings"} onClick={() => void call("settings", "/admin/ad-safety", "POST", body, "Saved. New ads and card claims follow these rules from now on.")}>Save</button>
          {dirty && <button type="button" className="btn btn-small btn-outline" onClick={() => setDraft(saved)}>Undo changes</button>}
          {data.settings.updatedAt !== null && <span className="muted">Last changed {when(data.settings.updatedAt)}{data.settings.updatedBy !== null ? ` by ${data.settings.updatedBy}` : ""}</span>}
        </div>
      </section>

      <section className="card adm-safety-section">
        <h2>Ad networks</h2>
        <p className="muted">Pause stops a network at once: the editor stops asking it for cards and its cards stop paying. The guards below pause a network by themselves when its traffic looks automated; only you can resume it.</p>
        {ids.length === 0 ? <p className="muted">No partner network is connected. Add one in <a href="/admin/ad-networks">Ad networks</a>.</p> : (
          <div className="adm-stack-list">
            {ids.map((id) => {
              const network = chatNetworks.find((one) => one.id === id);
              const breaker = breakerFor(id);
              return (
                <article key={id} className="adm-row adm-safety-network" data-paused={breaker !== undefined}>
                  <header className="adm-row-head">
                    <strong>{network?.name ?? id}</strong>
                    <span className="adm-safety-state">{breaker !== undefined ? "Paused" : network?.enabled === false ? "Turned off in Ad networks" : "Running"}</span>
                  </header>
                  {breaker !== undefined && <p className="muted">{reasonLabel(breaker.reason)}{breaker.openedAt !== null ? ` · since ${when(breaker.openedAt)}` : ""}</p>}
                  <div className="adm-row-actions">
                    {breaker !== undefined ? (
                      <button type="button" className="btn btn-small btn-primary" disabled={busy === id} onClick={() => {
                        if (window.confirm(`Resume ${network?.name ?? id}? Its cards will show and pay again.`)) void call(id, `/admin/ad-integrity/${encodeURIComponent(id)}/reset`, "POST", {}, `${network?.name ?? id} is running again.`);
                      }}>Resume</button>
                    ) : (
                      <button type="button" className="btn btn-small btn-outline" disabled={busy === id} onClick={() => {
                        const note = window.prompt(`Pause ${network?.name ?? id} now? Add a note for the record (optional).`, "");
                        if (note !== null) void call(id, `/admin/ad-integrity/${encodeURIComponent(id)}/pause`, "POST", { note }, `${network?.name ?? id} is paused.`);
                      }}>Pause</button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      <section className="card adm-safety-section">
        <h2>Suspicious traffic</h2>
        {traffic === null ? <p className="muted">Not counted on this database yet. Run migration 20261206120000_ad_traffic.sql; until then no claim is checked against these rules.</p> : (
          <>
            <p className="muted">Counted {when(traffic.countedAt)}. A claim can show more than one signal.</p>
            <table className="adm-table">
              <thead><tr><th>Signal</th><th>Rule</th><th>Last day</th><th>Last 7 days</th><th>Refused, 7 days</th></tr></thead>
              <tbody>
                {SIGNALS.map((signal) => {
                  const seen = traffic.bySignal[signal.id] ?? { last1d: 0, last7d: 0, enforced7d: 0 };
                  return (
                    <tr key={signal.id}>
                      <td>{signal.label}</td>
                      <td className="muted">{MODES.find((mode) => mode.id === data.settings.traffic?.[signal.rule])?.label ?? "Count only"}</td>
                      <td>{seen.last1d.toLocaleString()}</td>
                      <td>{seen.last7d.toLocaleString()}</td>
                      <td>{seen.enforced7d.toLocaleString()}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {traffic.topAccounts.length > 0 && (
              <>
                <h3>Accounts with the most signals, last 7 days</h3>
                <table className="adm-table">
                  <thead><tr><th>Account</th><th>Signals</th><th>Kinds</th><th>Last</th></tr></thead>
                  <tbody>
                    {traffic.topAccounts.map((account) => (
                      <tr key={account.uid}>
                        <td className="mono"><a href={`/admin/people?q=${encodeURIComponent(account.uid)}`}>{account.uid}</a></td>
                        <td>{account.signals.toLocaleString()}</td>
                        <td className="muted">{account.kinds.map((kind) => SIGNALS.find((signal) => signal.id === kind)?.label ?? kind).join(", ")}</td>
                        <td className="muted">{when(account.last)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
      </section>

      <section className="card adm-safety-section">
        <h2>Recent alerts</h2>
        {data.alerts.length === 0 ? <p className="muted">No alerts. Each automatic pause, and each pause by hand, is listed here.</p> : (
          <ul className="adm-safety-alerts">
            {data.alerts.slice(0, 20).map((alert) => (
              <li key={alert.id}>
                <strong>{alert.network}</strong> · {reasonLabel(alert.reason)} · <span className="muted">{when(alert.at)}</span>
                {typeof alert.details["note"] === "string" && <span className="muted"> · {String(alert.details["note"])}</span>}
                {typeof alert.details["country"] === "string" && <span className="muted"> · {String(alert.details["country"])}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card adm-safety-section">
        <h2>Held earnings</h2>
        <p className="muted">Money credited by a partner that is reviewing it. Held money stays in each balance but cannot be converted or withdrawn; releasing it restores the account exactly. Nothing is ever taken away here.</p>
        {data.holds === null ? <p className="muted">Holds are not set up on this database.</p> : data.holds.accounts === 0 ? <p className="muted">Nothing is held.</p> : (
          <>
            <div className="adm-row-actions">
              <button type="button" className="btn btn-small btn-outline" disabled={busy === "release-all"} onClick={() => {
                if (window.confirm(`Release every hold (${data.holds!.accounts.toLocaleString()} accounts, ${money(data.holds!.heldMicros)})? Each account can convert and withdraw it again.`)) void call("release-all", "/admin/earning-holds/release", "POST", { all: true }, "Every hold was released.");
              }}>Release all</button>
            </div>
            <table className="adm-table">
              <thead><tr><th>Account</th><th>Held</th><th>Already spent</th><th>Held since</th><th></th></tr></thead>
              <tbody>
                {data.holds.holds.map((hold) => (
                  <tr key={`${hold.uid}:${hold.reason}`}>
                    <td className="mono">{hold.uid}</td>
                    <td className="money">{money(hold.heldMicros)}</td>
                    <td className="money muted">{money(hold.alreadySpentMicros)}</td>
                    <td className="muted">{when(hold.placedAt)}</td>
                    <td><button type="button" className="btn btn-small btn-outline" disabled={busy === hold.uid} onClick={() => void call(hold.uid, "/admin/earning-holds/release", "POST", { uid: hold.uid, reason: hold.reason }, "Released.")}>Release</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.holds.accounts > data.holds.holds.length && <p className="muted">Showing the largest {data.holds.holds.length.toLocaleString()} of {data.holds.accounts.toLocaleString()}.</p>}
          </>
        )}
      </section>
    </>
  );
}

function TrafficRule({ title, hint, value, onChange }: { title: string; hint: string; value: TrafficMode; onChange: (mode: TrafficMode) => void }) {
  return (
    <div className="adm-safety-rule">
      <span><strong>{title}</strong><small>{hint}</small></span>
      <div className="adm-segmented" role="radiogroup" aria-label={title}>
        {MODES.map((mode) => (
          <label key={mode.id} data-on={value === mode.id}>
            <input type="radio" name={`rule-${title}`} checked={value === mode.id} onChange={() => onChange(mode.id)} />
            {mode.label}
          </label>
        ))}
      </div>
    </div>
  );
}
