"use client";

import { useState } from "react";
import { ArrowRight } from "lucide";
import { Icon } from "@/components/Icon";
import Link from "@/components/IntentLink";

type Tier = { name: string; id: string; credits: number; monthly: number; yearly: number | null };
const dollars = (cents: number) => "$" + (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function PlanCompare({ tiers, available }: { tiers: readonly Tier[]; available: boolean }) {
  const first = tiers[0],
    last = tiers.at(-1);
  const [credits, setCredits] = useState(first?.credits ?? 0);
  const [annual, setAnnual] = useState(false);
  if (!first || !last) return null;
  const showAnnual = available && tiers.length > 1 && tiers.every((t) => t.yearly !== null);
  const period = annual && showAnnual ? "year" : "month";
  const selected = tiers.find((t) => credits <= t.credits) ?? last;
  const cost = (t: Tier) => (period === "year" && t.yearly !== null ? t.yearly : t.monthly);
  const paid = selected.monthly > 0;
  const savings = selected.monthly * 12 - cost(selected);
  const checkout =
    "/ai-tokens?plan=" + selected.id + (period === "year" ? "&billing=year" : "") + "&go=1#plans";
  return (
    <div className="ac">
      <section className="ac-wrap sub" id="pricing">
        <h1>Find your plan.</h1>
        <p className="deck">
          {first.credits > 0
            ? "Start free with " + first.credits.toLocaleString("en-US") + " daily AI credits."
            : "Start free with sponsored models."}
        </p>
        {tiers.length > 1 && (
          <div className="cost">
            <div className="between">
              <label htmlFor="credits">Daily credits</label>
              <output id="count" htmlFor="credits">
                {credits.toLocaleString("en-US")}
              </output>
            </div>
            <input
              id="credits"
              type="range"
              min={Math.min(1, first.credits)}
              max={last.credits}
              value={credits}
              onChange={(e) => setCredits(e.target.valueAsNumber)}
              style={{
                ["--f" as string]:
                  (100 * (credits - Math.min(1, first.credits))) /
                    Math.max(last.credits - Math.min(1, first.credits), 1) +
                  "%",
              }}
            />
          </div>
        )}
        <div className="between payhead">
          {showAnnual && (
            <div className="toggle" role="group" aria-label="Billing period">
              <button aria-pressed={!annual} onClick={() => setAnnual(false)}>
                Monthly
              </button>
              <button aria-pressed={annual} onClick={() => setAnnual(true)}>
                Yearly{tiers.slice(1).every((t) => t.yearly === 10 * t.monthly) ? " · 2 months free" : ""}
              </button>
            </div>
          )}
          <Link href="/ai-tokens" className="textbtn">
            Manage credits <Icon node={ArrowRight} />
          </Link>
        </div>
        <div className="tiers" role="group" aria-label="Choose a plan">
          <div className="tr labels">
            <span>Plan</span>
            <span>Credits / day</span>
            <span>Per {period}</span>
          </div>
          {tiers.map((t) => (
            <button
              type="button"
              key={t.id}
              aria-pressed={selected === t}
              onClick={() => setCredits(t.credits)}
              className="tr"
            >
              <b>{t.name}</b>
              <span>{t.credits.toLocaleString("en-US")}</span>
              <strong key={period} className="ac-enter">
                {dollars(cost(t))}
              </strong>
            </button>
          ))}
        </div>
        <div className="between final">
          <div role="status">
            <b>
              {selected.name} covers {credits.toLocaleString("en-US")} credits a day.
            </b>
            <p>
              {!paid
                ? "No subscription required."
                : dollars(cost(selected)) + " billed " + (period === "year" ? "yearly." : "monthly.")}
              {paid && period === "year" && savings > 0 ? " Save " + dollars(savings) + " per year." : ""}
            </p>
          </div>
          {paid && !available ? (
            <Link className="ac-btn" href="/versions">
              Get free editor
            </Link>
          ) : (
            <Link className="ac-btn" href={paid ? checkout : "/versions"}>
              {paid ? "Choose " + selected.name : "Get ADCode"} <Icon node={ArrowRight} />
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}
