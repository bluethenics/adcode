"use client";

import { useEffect, useState } from "react";
import { bonusViews, fetchAdvertiserOffer, offerDollars, offerEnds, offerTerms, type AdvertiserOfferView } from "@/lib/advertiserOffer";

/**
 * The live first-deposit match, or null. A page that read it on the server passes it as
 * `initial` so it is in the first paint; the browser then asks once per page, so an offer
 * switched off in the admin panel leaves the page within a minute.
 */
export function useAdvertiserOffer(initial: AdvertiserOfferView | null = null): AdvertiserOfferView | null {
  const [offer, setOffer] = useState(initial);
  useEffect(() => {
    let alive = true;
    void fetchAdvertiserOffer().then((next) => { if (alive) setOffer(next); });
    return () => { alive = false; };
  }, []);
  return offer;
}

/** "Add $50, get $50 more" when the two match, else "Deposit $100 or more, get $50 more". */
export function offerHeadline(offer: AdvertiserOfferView): string {
  const minimum = offerDollars(offer.minimumMicros);
  const bonus = offerDollars(offer.bonusMicros);
  return offer.minimumMicros === offer.bonusMicros ? `Add ${minimum}, get ${bonus} more` : `Deposit ${minimum} or more, get ${bonus} more`;
}

/**
 * The offer, stated three ways:
 *  - `badge`: one line with a tag, for a hero or a band;
 *  - `panel`: the line, what the bonus buys, and the terms, beside a price;
 *  - `inline`: a sentence fragment for running text.
 * Nothing renders while the offer is off, so no page ever promises a match that a deposit
 * would not get.
 */
export function MatchOffer({ initial = null, variant = "badge", className }: { initial?: AdvertiserOfferView | null; variant?: "badge" | "panel" | "inline"; className?: string }) {
  const offer = useAdvertiserOffer(initial);
  if (offer === null) return null;
  const bonus = offerDollars(offer.bonusMicros);
  const ends = offerEnds(offer);
  const classes = ["adv-match", `adv-match-${variant}`, className].filter(Boolean).join(" ");

  if (variant === "inline") {
    return <span className={classes}>Your first deposit is matched: {offerHeadline(offer).toLowerCase()} in ad credit{ends === null ? "" : `, ${ends}`}.</span>;
  }

  if (variant === "panel") {
    return (
      <div className={classes} role="note">
        <p className="adv-match-title"><span className="adv-match-tag" aria-hidden="true">[+{bonus}]</span> First deposit matched</p>
        <p className="adv-match-body">
          {offerHeadline(offer)} in ad credit{ends === null ? "" : `, ${ends}`}. That is {bonusViews(offer).toLocaleString("en-US")} more
          verified views at the floor bid, on us.
        </p>
        <p className="adv-match-terms">{offerTerms(offer)}</p>
      </div>
    );
  }

  return (
    <p className={classes} role="note">
      <span className="adv-match-tag" aria-hidden="true">[+{bonus}]</span>
      <span><strong>First deposit matched.</strong> {offerHeadline(offer)} in ad credit{ends === null ? "" : `, ${ends}`}.</span>
    </p>
  );
}
