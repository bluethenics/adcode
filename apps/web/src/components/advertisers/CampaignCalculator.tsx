"use client";

import { useId, useMemo, useState } from "react";
import { ArrowRight } from "lucide";
import { Icon } from "@/components/Icon";
import { bar } from "@/components/ascii/grid";
import { seedCampaignDraft } from "@/lib/campaignDraft";
import { ECONOMICS } from "@/lib/site";
import NumberFlow from "@number-flow/react";
import { AdvertiseLink } from "./AdvertiseLink";
import { useAdvertiserOffer } from "./MatchOffer";
import { bonusViews, offerDollars } from "@/lib/advertiserOffer";

const STOPS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000] as const;
const FLOOR_BLOCK = Number(ECONOMICS.floorBlockMicros) / 1_000_000;
const PER_BLOCK = Number(ECONOMICS.impressionsPerBlock);

const whole = (value: number) => Math.round(value).toLocaleString("en-US");

function parse(value: string, max: number): number | null {
  const number = Number(value.replace(",", "."));
  return Number.isFinite(number) && number > 0 && number <= max ? number : null;
}

/**
 * What a budget buys, and what it might bring back on the advertiser's own numbers.
 *
 * The views are the billing arithmetic at the floor bid. Clicks
 * and sign-ups are not ours to promise: they come from rates the advertiser types in, are
 * labelled as theirs, and start at modest defaults they are invited to change.
 */
export function CampaignCalculator() {
  const id = useId();
  const [stop, setStop] = useState(5);
  const [ctr, setCtr] = useState("1");
  const [signup, setSignup] = useState("5");
  const [value, setValue] = useState("");
  const budget = STOPS[stop] ?? 100;
  // A first deposit this size is matched while the offer is on: the extra views are real.
  const offer = useAdvertiserOffer();
  const matched = offer !== null && budget * 1_000_000 >= Number(offer.minimumMicros) ? bonusViews(offer) : 0;

  const result = useMemo(() => {
    const views = Math.floor(budget / FLOOR_BLOCK) * PER_BLOCK + matched;
    const clickRate = parse(ctr, 100);
    const signupRate = parse(signup, 100);
    const worth = parse(value, 1_000_000);
    const clicks = clickRate === null ? null : (views * clickRate) / 100;
    const signups = clicks === null || signupRate === null ? null : (clicks * signupRate) / 100;
    return {
      views,
      clicks,
      signups,
      perClick: clicks !== null && clicks > 0 ? budget / clicks : null,
      perSignup: signups !== null && signups > 0 ? budget / signups : null,
      back: signups !== null && worth !== null ? signups * worth : null,
    };
  }, [budget, ctr, signup, value, matched]);

  const carry = () => seedCampaignDraft({ budget: String(budget) });

  return (
    <div className="adv-calc">
      <div className="adv-calc-inputs" role="group" aria-label="Your campaign numbers">
        <label className="adv-calc-budget" htmlFor={`${id}-budget`}>
          <span>Budget</span>
          <strong className="money">${whole(budget)}</strong>
          <input
            id={`${id}-budget`}
            type="range"
            min={0}
            max={STOPS.length - 1}
            step={1}
            value={stop}
            aria-valuetext={`$${whole(budget)}`}
            onChange={(event) => setStop(Number(event.target.value))}
          />
        </label>
        <div className="adv-calc-assume">
          <p>Your assumptions</p>
          <label htmlFor={`${id}-ctr`}><span>Click rate</span><span className="adv-calc-unit"><input id={`${id}-ctr`} inputMode="decimal" value={ctr} onChange={(event) => setCtr(event.target.value)} />%</span></label>
          <label htmlFor={`${id}-signup`}><span>Clicks that sign up</span><span className="adv-calc-unit"><input id={`${id}-signup`} inputMode="decimal" value={signup} onChange={(event) => setSignup(event.target.value)} />%</span></label>
          <label htmlFor={`${id}-value`}><span>A customer is worth</span><span className="adv-calc-unit">$<input id={`${id}-value`} inputMode="decimal" value={value} placeholder="e.g. 50" onChange={(event) => setValue(event.target.value)} /></span></label>
        </div>
      </div>
      <div className="adv-calc-out" aria-live="polite">
        <dl>
          <div className="adv-calc-views">
            <dt>Verified views at the floor bid</dt>
            <dd><Count value={result.views} /></dd>
            {matched > 0 && offer !== null && <dd className="adv-calc-match">including {whole(matched)} from the {offerDollars(offer.bonusMicros)} first-deposit match</dd>}
            <dd className="adv-calc-bar" aria-hidden="true">{bar((stop + 1) * (24 / STOPS.length), 24)}</dd>
          </div>
          <div><dt>Clicks</dt><dd>{result.clicks === null ? "-" : <Count value={result.clicks} />}</dd></div>
          <div><dt>Cost per click</dt><dd>{result.perClick === null ? "-" : <Dollars value={result.perClick} />}</dd></div>
          <div><dt>Sign-ups</dt><dd>{result.signups === null ? "-" : <Count value={result.signups} />}</dd></div>
          <div><dt>Cost per sign-up</dt><dd>{result.perSignup === null ? "-" : <Dollars value={result.perSignup} />}</dd></div>
          {result.back !== null && <div className="adv-calc-back"><dt>Worth to you</dt><dd className="money"><Dollars value={result.back} /></dd></div>}
        </dl>
        <p className="adv-calc-note">
          Views are what the budget buys at the $1 floor bid per 500. A higher maximum wins
          more slots when demand rises, and still pays only just over the next bid. Clicks and
          sign-ups use your rates, not ours.
        </p>
        <AdvertiseLink placement="budget-calculator" value={budget} href="/portal/campaigns/new" className="adv-primary" onClick={carry}>
          Start with ${whole(budget)} <Icon node={ArrowRight} />
        </AdvertiseLink>
      </div>
    </div>
  );
}

/*
 * Figures that roll to their new value as the budget moves, rather than jumping: the eye
 * follows a number that counts, and the change is the point of the slider. NumberFlow
 * renders the plain number on the server and honours reduced motion by itself.
 */
function Count({ value }: { value: number }) {
  return <NumberFlow value={Math.round(value)} locales="en-US" format={{ maximumFractionDigits: 0 }} />;
}

function Dollars({ value }: { value: number }) {
  return (
    <NumberFlow
      value={value >= 100 ? Math.round(value) : Math.round(value * 100) / 100}
      locales="en-US"
      format={value >= 100 ? { style: "currency", currency: "USD", maximumFractionDigits: 0 } : { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }}
    />
  );
}
