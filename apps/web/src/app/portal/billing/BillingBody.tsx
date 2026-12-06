"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Lock } from "lucide";
import { Icon } from "@/components/Icon";
import { useAuth } from "@/components/AuthProvider";
import { SignInCard } from "@/components/SignInCard";
import { PortalError, PortalSkeleton, usePortal } from "@/components/advertisers/portal/PortalShell";
import { apiFetch, MESSAGES, type CheckoutView } from "@/lib/api";
import { money, dollarsToMicros } from "@/components/money";
import { campaignState } from "@/lib/portalModel";
import { offerDollars, offerTerms, parseAdvertiserOffer, type AdvertiserOfferView } from "@/lib/advertiserOffer";
import { offerHeadline } from "@/components/advertisers/MatchOffer";
import { billingCountryCode, BILLING_COUNTRY_HINT } from "@/lib/billingCountry";
import NumberFlow from "@number-flow/react";

/** The match as this advertiser stands with it (GET /v1/portal/offer). */
type PortalOffer = AdvertiserOfferView & { matched: boolean; matchedMicros: string };

const PRESETS = ["50", "100", "500", "1000"] as const;

/**
 * Credits: what the balance is, what live campaigns are holding, and the way to add more.
 *
 * Payment happens on Dodo Payments' hosted page, so no card details touch this site. A
 * campaign page that is waiting for credits links here with `?amount=` set to exactly the
 * shortfall, so the fix is one click and one payment.
 */
export function BillingBody() {
  const portal = usePortal();
  const { user } = useAuth();
  const [amount, setAmount] = useState("100");
  const [country, setCountry] = useState("US");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offer, setOffer] = useState<PortalOffer | null>(null);

  // Whether a first deposit would still be matched, and what was matched already.
  useEffect(() => {
    if (portal.status !== "ready") return;
    let alive = true;
    void (async () => {
      const found = await apiFetch<PortalOffer>({ path: "/portal/offer", token: await portal.token() });
      if (!alive || !found.ok) return;
      const view = parseAdvertiserOffer(found.value);
      if (view !== null) setOffer({ ...view, matched: found.value.matched === true, matchedMicros: typeof found.value.matchedMicros === "string" ? found.value.matchedMicros : "0" });
    })();
    return () => { alive = false; };
  }, [portal.status]);

  useEffect(() => {
    const asked = new URLSearchParams(globalThis.location.search).get("amount");
    if (asked !== null && dollarsToMicros(asked) !== null) setAmount(asked);
  }, []);
  useEffect(() => {
    if (email.length === 0 && (user?.email ?? portal.email) != null) setEmail(user?.email ?? portal.email ?? "");
  }, [user, portal.email, email.length]);

  if (portal.status === "checking" || portal.status === "loading") return <PortalSkeleton />;
  if (portal.status === "signed-out") return <div className="ap-signin"><SignInCard heading="Sign in to manage credits" audience="advertiser" headingTag="h2" initialMode="in" /></div>;
  if (portal.status === "error") return <PortalError message={portal.error} onRetry={() => void portal.reload()} />;
  if (portal.status === "none") {
    return (
      <div className="ap-state">
        <h2>Credits come with your first campaign</h2>
        <p>Build a campaign first. Your advertiser account is created when you launch it, and you can add credits right after.</p>
        <Link href="/portal/campaigns/new" className="ap-btn ap-btn-primary">Build my campaign <Icon node={ArrowRight} /></Link>
      </div>
    );
  }

  const advertiser = portal.advertiser;
  const waiting = portal.campaigns.map((c) => campaignState(c, advertiser)).filter((s) => s.tone === "waiting");

  const pay = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const micros = dollarsToMicros(amount);
    if (micros === null) return setError("Enter an amount like 100 or 100.00.");
    if (BigInt(micros) < 1_000_000n) return setError("The minimum payment is $1.00.");
    if (BigInt(micros) % 10_000n !== 0n) return setError("Amounts are charged in whole cents.");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Enter the email address for your receipt.");
    const billingCountry = billingCountryCode(country);
    if (!/^[A-Z]{2}$/.test(billingCountry)) return setError(BILLING_COUNTRY_HINT);
    if (billingCountry !== country) setCountry(billingCountry);

    setBusy(true);
    setError(null);
    const session = await apiFetch<CheckoutView>({ path: "/portal/checkout", token: await portal.token(), method: "POST", body: { amountMicros: micros, billingCountry, email: email.trim() } });
    if (!session.ok) {
      setBusy(false);
      setError(MESSAGES[session.error]);
      return;
    }
    window.location.href = session.value.checkoutUrl;
  };

  return (
    <>
      <header className="ap-page-head">
        <div>
          <h1>Billing</h1>
          <p>Credits you buy stay in your balance until a campaign spends them on verified views.</p>
        </div>
      </header>

      <dl className="ap-kpis ap-kpis-3">
        <div><dt>Available</dt><dd className="money">{money(advertiser?.availableMicros ?? "0")}</dd></div>
        <div><dt>Held by live campaigns</dt><dd className="money">{money(advertiser?.reservedMicros ?? "0")}</dd></div>
        <div>
          <dt>{offer?.matched === true ? "Credit added all time" : "Bought all time"}</dt>
          <dd className="money">{money(advertiser?.fundedMicros ?? "0")}</dd>
          {offer?.matched === true && <dd className="ap-kpi-note">Including {offerDollars(offer.matchedMicros)} first-deposit match</dd>}
        </div>
      </dl>

      {waiting.length > 0 && (
        <div className="ap-banner" data-tone="warn" role="status">
          <p>{waiting.length === 1 ? "One campaign is" : `${waiting.length} campaigns are`} waiting for credits. It goes live by itself once the balance covers it.</p>
        </div>
      )}

      <form className="ap-panel ap-pay" onSubmit={pay} noValidate>
        <h2>Add credits</h2>
        {error !== null && <p className="ap-field-error" role="alert">{error}</p>}
        {offer !== null && offer.live && !offer.matched && (() => {
          const micros = dollarsToMicros(amount);
          const qualifies = micros !== null && BigInt(micros) >= BigInt(offer.minimumMicros);
          const total = micros === null ? null : BigInt(micros) + BigInt(offer.bonusMicros);
          return (
            <div className="ap-match" role="status">
              <p className="ap-match-title"><span aria-hidden="true">[+{offerDollars(offer.bonusMicros)}]</span> Your first deposit is matched. {offerHeadline(offer)}.</p>
              <p className="ap-match-line">
                {qualifies && total !== null
                  ? <>This payment adds <strong className="money"><NumberFlow value={Number(total) / 1_000_000} locales="en-US" format={{ style: "currency", currency: "USD", maximumFractionDigits: 2, minimumFractionDigits: Number(total) % 1_000_000 === 0 ? 0 : 2 }} /></strong> of credit: {offerDollars(String(micros))} you pay and {offerDollars(offer.bonusMicros)} from us.</>
                  : <>Make this deposit {offerDollars(offer.minimumMicros)} or more to get the {offerDollars(offer.bonusMicros)}.</>}
              </p>
              <p className="ap-match-terms">{offerTerms(offer)}</p>
            </div>
          );
        })()}
        <fieldset className="ap-budget">
          <legend>Amount</legend>
          <div className="ap-presets" role="group" aria-label="Amount shortcuts">
            {PRESETS.map((preset) => (
              <button key={preset} type="button" aria-pressed={Number(amount) === Number(preset)} onClick={() => setAmount(preset)}>
                ${Number(preset).toLocaleString("en-US")}
              </button>
            ))}
          </div>
          <div className="ap-money">
            <span aria-hidden="true">$</span>
            <input aria-label="Amount in dollars" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/^\$/, ""))} />
          </div>
        </fieldset>
        <div className="ap-pay-row">
          <div className="field">
            <label htmlFor="b-email">Receipt email</label>
            <input id="b-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field ap-field-short">
            <label htmlFor="b-country">Country code</label>
            <input id="b-country" className="input" maxLength={2} autoComplete="country" value={country} aria-describedby="b-country-hint" onChange={(e) => setCountry(e.target.value.toUpperCase())} />
            <span id="b-country-hint" className="field-hint">Two letters: US, GB for the UK, DE</span>
          </div>
        </div>
        <button type="submit" className="ap-btn ap-btn-primary ap-btn-large" disabled={busy}>
          {busy ? "Opening checkout…" : `Continue to payment`}<Icon node={ArrowRight} />
        </button>
        <p className="field-hint ap-pay-note">
          <Icon node={Lock} />Checkout by Dodo Payments, charged in US dollars. Credits are added after a signed payment confirmation, usually within seconds.
        </p>
      </form>
    </>
  );
}
