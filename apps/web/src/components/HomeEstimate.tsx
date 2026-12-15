"use client";

import { type ReactNode, useState } from "react";
import { ArrowRight, Plus } from "lucide";
import { AdvertiseLink } from "./advertisers/AdvertiseLink";
import { Icon } from "./Icon";
import { LandingBidBuilder } from "./LandingBidBuilder";
import { FLOOR, dollars } from "@/lib/advertisers";
import { ECONOMICS } from "@/lib/site";
import { campaignNumbers } from "@/lib/campaignPricing";
import { seedCampaignDraft } from "@/lib/campaignDraft";

const blocks = [10, 25, 100, 500];

export function HomeEstimate({ children }: { children: ReactNode }) {
  const [amount, setAmount] = useState("25");
  const chosen = campaignNumbers(FLOOR.block, amount);

  function saveBudget() {
    if (!chosen) return;
    try {
      seedCampaignDraft({ budget: String(chosen.budgetMicros / 1_000_000n) });
    } catch {
      // Visitors who block session storage can still enter a budget in the builder.
    }
  }

  return (
    <section id="advertise" aria-labelledby="advertise-heading">
      <div className="ac studio-home">
        <div className="ac-wrap home-explore">
          {children}
          <div className="home-estimate">
            <h3 id="estimate-budget">Choose a budget</h3>
            <div className="toggle" role="group" aria-labelledby="estimate-budget">
              {blocks.map((count) => (
                <button
                  key={count}
                  type="button"
                  aria-pressed={amount === String(count)}
                  onClick={() => setAmount(String(count))}
                >
                  {dollars(BigInt(count) * ECONOMICS.floorBlockMicros)}
                </button>
              ))}
            </div>
            <output aria-live="polite">
              {chosen ? (
                <>
                  Up to <strong>{chosen.impressions.toLocaleString("en-US")}</strong> verified views
                </>
              ) : (
                "Choose a budget above."
              )}
            </output>
            <p>Actual delivery depends on the audience you choose and available views.</p>
            <AdvertiseLink
              href="/portal/campaigns/new"
              placement="home-estimate"
              className="ac-btn"
              onClick={saveBudget}
            >
              Start a campaign <Icon node={ArrowRight} />
            </AdvertiseLink>
          </div>
        </div>
      </div>
      <details className="quick-campaign" id="quick-campaign">
        <summary>
          Create your first campaign in one form <Icon node={Plus} />
        </summary>
        <LandingBidBuilder preset={{ blocks: amount, change: setAmount }} />
      </details>
    </section>
  );
}
