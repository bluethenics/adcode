"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { when } from "@/components/money";
import { apiFetch, MESSAGES } from "@/lib/api";

/*
 * Admin > Money > Advertisers: the first-deposit match (services/api advertiserOffer.ts).
 *
 * An advertiser's first deposit of at least the minimum gets the bonus in ad credit, once per
 * advertiser and per owner. The payment webhook grants it, so what is saved here is what the
 * next settled payment does, and the public site shows the offer only while it is on.
 */

interface Offer { enabled: boolean; live: boolean; minimumDollars: number; bonusDollars: number; endsAt: number | null; updatedAt: number | null; updatedBy: string | null }
interface Draft { enabled: boolean; minimumDollars: string; bonusDollars: string; endsOn: string }

const toDraft = (offer: Offer): Draft => ({
  enabled: offer.enabled,
  minimumDollars: String(offer.minimumDollars),
  bonusDollars: String(offer.bonusDollars),
  endsOn: offer.endsAt === null ? "" : new Date(offer.endsAt).toISOString().slice(0, 10),
});

export function AdvertiserOffer() {
  const { token } = useAuth();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const found = await apiFetch<{ offer: Offer }>({ path: "/admin/advertiser-offer", token: await token() });
    if (found.ok) { setOffer(found.value.offer); setDraft(toDraft(found.value.offer)); }
    else setError(MESSAGES[found.error]);
  }, [token]);

  useEffect(() => void load(), [load]);

  if (offer === null || draft === null) {
    return error === null ? null : <div className="notice" data-tone="error" role="alert">{error}</div>;
  }

  const minimum = Number(draft.minimumDollars);
  const bonus = Number(draft.bonusDollars);
  // The end of the chosen day, UTC, so "ends 31 December" includes the 31st.
  const endsAt = draft.endsOn === "" ? null : Date.parse(`${draft.endsOn}T23:59:59Z`);
  const valid = Number.isInteger(minimum) && minimum >= 1 && Number.isInteger(bonus) && bonus >= 1 && bonus <= minimum && (endsAt === null || endsAt > Date.now());
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(offer));

  const save = async () => {
    setBusy(true);
    setNotice(null);
    setError(null);
    const result = await apiFetch<{ offer: Offer }>({ path: "/admin/advertiser-offer", token: await token(), method: "POST", body: { enabled: draft.enabled, minimumDollars: minimum, bonusDollars: bonus, endsAt } });
    setBusy(false);
    if (result.ok) {
      setOffer(result.value.offer);
      setDraft(toDraft(result.value.offer));
      setNotice(result.value.offer.live ? "Saved. The next first deposit that qualifies is matched, and the site shows the offer within a minute." : "Saved. The offer is off: no deposit is matched and the site stops showing it within a minute.");
    } else setError(MESSAGES[result.error]);
  };

  return (
    <section className="card adm-offer">
      {error !== null && <div className="notice" data-tone="error" role="alert">{error}</div>}
      {notice !== null && <div className="notice" data-tone="success" role="status">{notice}</div>}
      <header className="adm-offer-head">
        <div>
          <h2>First deposit match</h2>
          <p className="muted">
            An advertiser&apos;s first deposit of at least the minimum gets the bonus in ad credit, once per advertiser and per
            owner. A refund or chargeback of that deposit takes the bonus back. Matched credit buys views like any other, and is
            never refunded or paid out.
          </p>
        </div>
        <span className="adm-offer-state" data-live={offer.live}>{offer.live ? "Live" : "Off"}</span>
      </header>
      <label className="adm-offer-switch">
        <input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} />
        <span>Match first deposits</span>
      </label>
      <div className="adm-offer-fields">
        <label>
          <span>Smallest deposit that qualifies</span>
          <span className="adm-offer-money">$<input inputMode="numeric" value={draft.minimumDollars} onChange={(event) => setDraft({ ...draft, minimumDollars: event.target.value.replace(/\D/g, "") })} /></span>
        </label>
        <label>
          <span>Bonus credit, at most the minimum</span>
          <span className="adm-offer-money">$<input inputMode="numeric" value={draft.bonusDollars} onChange={(event) => setDraft({ ...draft, bonusDollars: event.target.value.replace(/\D/g, "") })} /></span>
        </label>
        <label>
          <span>Ends (optional)</span>
          <input type="date" value={draft.endsOn} onChange={(event) => setDraft({ ...draft, endsOn: event.target.value })} />
        </label>
      </div>
      {!valid && <p className="adm-offer-warn">Whole dollars, a bonus no larger than the minimum, and an end date in the future.</p>}
      <p className="muted">
        What it costs: matched credit is spent on verified views like bought credit, so half of it is paid to developers who
        saw the cards. A ${Number.isFinite(bonus) ? bonus : 0} match spent in full pays developers ${Number.isFinite(bonus) ? (bonus / 2).toFixed(2) : "0"}.
      </p>
      <div className="adm-row-actions">
        <button type="button" className="btn btn-small btn-primary" disabled={!dirty || !valid || busy} onClick={() => void save()}>{busy ? "Saving" : "Save"}</button>
        {dirty && <button type="button" className="btn btn-small btn-outline" onClick={() => setDraft(toDraft(offer))}>Undo changes</button>}
        {offer.updatedAt !== null && <span className="muted">Last changed {when(offer.updatedAt)}{offer.updatedBy !== null ? ` by ${offer.updatedBy}` : ""}</span>}
      </div>
    </section>
  );
}
