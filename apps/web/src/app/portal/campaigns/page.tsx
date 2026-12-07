"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronRight, Plus, Search } from "lucide";
import { Icon } from "@/components/Icon";
import { SignInCard } from "@/components/SignInCard";
import { money, moneyProgress } from "@/components/money";
import { PortalError, PortalSkeleton, usePortal } from "@/components/advertisers/portal/PortalShell";
import { PortalTabs, readTab, writeTab } from "@/components/advertisers/portal/PortalTabs";
import { campaignState, ctr, type CampaignTone } from "@/lib/portalModel";
import type { CampaignView } from "@/lib/api";

type Filter = "all" | CampaignTone;
type Sort = "newest" | "views" | "spent";

const FILTERS: readonly { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "live", label: "Live" },
  { id: "waiting", label: "Needs credits" },
  { id: "paused", label: "Paused" },
  { id: "ended", label: "Ended" },
];

const EMPTY: Record<Filter, string> = {
  all: "No campaigns match that search.",
  live: "Nothing is serving right now. Set a paused campaign live, or start a new one.",
  waiting: "Every campaign is funded. Nothing is waiting for credits.",
  paused: "No paused campaigns.",
  ended: "No campaign has ended or used its whole budget yet.",
};

/** A campaign's spend as a share of its budget, 0 to 1, for the bar under the figure. */
function share(campaign: CampaignView): number {
  const budget = Number(campaign.budgetMicros);
  return budget > 0 ? Math.min(1, Number(campaign.spentMicros) / budget) : 0;
}

/**
 * Every campaign on one page: filtered by state, searched by name, sorted by what matters
 * that day. The overview shows how the account is doing; this is where a campaign is found.
 */
export default function PortalCampaigns() {
  const portal = usePortal();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("newest");

  useEffect(() => setFilter(readTab(FILTERS.map((one) => one.id), "all")), []);
  const choose = (next: Filter) => {
    setFilter(next);
    writeTab(next, "all");
  };

  const rows = useMemo(
    () => portal.campaigns.map((campaign) => ({ campaign, state: campaignState(campaign, portal.advertiser) })),
    [portal.campaigns, portal.advertiser],
  );
  const counts = useMemo(() => {
    const out: Record<Filter, number> = { all: rows.length, live: 0, waiting: 0, paused: 0, ended: 0 };
    for (const row of rows) out[row.state.tone]++;
    return out;
  }, [rows]);
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const kept = rows.filter((row) => (filter === "all" || row.state.tone === filter) && (needle === "" || row.campaign.name.toLowerCase().includes(needle)));
    return kept.sort((a, b) =>
      sort === "views" ? b.campaign.impressions - a.campaign.impressions
        : sort === "spent" ? Number(BigInt(b.campaign.spentMicros) - BigInt(a.campaign.spentMicros))
          : b.campaign.createdAt - a.campaign.createdAt);
  }, [rows, filter, query, sort]);

  if (portal.status === "checking" || portal.status === "loading") return <PortalSkeleton />;
  if (portal.status === "signed-out") {
    return <div className="ap-signin"><SignInCard heading="Sign in to see your campaigns" audience="advertiser" headingTag="h2" initialMode="in" /></div>;
  }
  if (portal.status === "error") return <PortalError message={portal.error} onRetry={() => void portal.reload()} />;

  const head = (
    <header className="ap-page-head">
      <div>
        <h1>Campaigns</h1>
        <p>Each one with its state and spend. Open one to change its ads, audience or budget.</p>
      </div>
      <Link href="/portal/campaigns/new" className="ap-btn ap-btn-primary"><Icon node={Plus} />New campaign</Link>
    </header>
  );

  if (rows.length === 0) {
    return (
      <>
        {head}
        <div className="ap-empty">
          <h2>No campaigns yet</h2>
          <p>A campaign is one card, an audience and a budget. Building one takes about five minutes, and you sign in only to launch it.</p>
          <Link href="/portal/campaigns/new" className="ap-btn ap-btn-primary">Build my first campaign <Icon node={ArrowRight} /></Link>
        </div>
      </>
    );
  }

  return (
    <>
      {head}
      <div className="ap-list-tools">
        <PortalTabs
          label="Show campaigns"
          idBase="ap-campaigns"
          value={filter}
          onChange={choose}
          tabs={FILTERS.map((one) => ({ id: one.id, label: one.label, count: counts[one.id] }))}
        />
        <div className="ap-list-search">
          <label className="ap-search">
            <Icon node={Search} />
            <span className="sr-only">Search campaigns</span>
            <input type="search" placeholder="Search by name" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
          <label className="ap-sort">
            <span className="sr-only">Sort campaigns</span>
            <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
              <option value="newest">Newest first</option>
              <option value="views">Most views</option>
              <option value="spent">Most spent</option>
            </select>
          </label>
        </div>
      </div>

      <section className="ap-panel ap-panel-flush ap-tab-panel" id={`ap-campaigns-${filter}`} role="tabpanel" aria-labelledby={`ap-campaigns-${filter}-tab`} key={filter}>
        {shown.length === 0 ? (
          <div className="ap-inline-state">
            <p>{query.trim() === "" ? EMPTY[filter] : `No ${filter === "all" ? "" : `${FILTERS.find((one) => one.id === filter)?.label.toLowerCase()} `}campaigns match "${query.trim()}".`}</p>
            {query.trim() !== "" && <button type="button" className="ap-btn ap-btn-small" onClick={() => setQuery("")}>Clear the search</button>}
          </div>
        ) : (
          <ul className="ap-campaign-list">
            {shown.map(({ campaign, state }) => (
              <li key={campaign.campaignId}>
                <Link href={`/portal/campaigns/${encodeURIComponent(campaign.campaignId)}`} className="ap-campaign-row">
                  <span className="ap-campaign-row-name">
                    <strong>{campaign.name}</strong>
                    <small>Started {new Date(campaign.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</small>
                  </span>
                  <span className="ap-chip" data-tone={state.tone}>{state.label}</span>
                  <span className="ap-campaign-row-figure"><strong>{campaign.impressions.toLocaleString("en-US")}</strong><small>views</small></span>
                  <span className="ap-campaign-row-figure ap-campaign-row-clicks"><strong>{campaign.clicks.toLocaleString("en-US")}</strong><small>{ctr(campaign.clicks, campaign.impressions) ?? "no"} click rate</small></span>
                  <span className="ap-campaign-row-spend">
                    <span><strong className="money">{moneyProgress(campaign.spentMicros)}</strong><small> of {money(campaign.budgetMicros)}</small></span>
                    <span className="ap-meter" aria-hidden="true"><i style={{ width: `${Math.round(share(campaign) * 100)}%` }} /></span>
                  </span>
                  <Icon node={ChevronRight} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
