"use client";

import { useCallback, useEffect, useState } from "react";
import { projectLabel } from "@/lib/advertisers";
import { useAuth } from "@/components/AuthProvider";
import { money, moneyProgress } from "@/components/money";
import { AdminSummary } from "@/components/AdminUI";
import { AdminLoader } from "@/components/AdminLoader";
import { apiFetch, MESSAGES, type CampaignView } from "@/lib/api";

/**
 * Admin > Ads > Active ads (services/api/src/admin.ts handleAdminActiveAds): every campaign an
 * advertiser has set live, the cards it can show, what it has delivered, and why a live
 * campaign is showing nothing. Partner networks and house ads are under Ad networks.
 */
interface ActiveAd {
  campaign: CampaignView;
  advertiserId: string;
  advertiserName: string;
  advertiserSuspended: boolean;
  leftMicros: string;
  creatives: { creativeId: string; advertiser: string; headline: string; body: string | null; clickUrl: string; status: "approved" | "pending" | "rejected" }[];
  blocked: "no-approved-card" | "budget-spent" | "advertiser-suspended" | null;
}

const BLOCKED: Record<NonNullable<ActiveAd["blocked"]>, string> = {
  "no-approved-card": "No approved card yet",
  "budget-spent": "Budget spent",
  "advertiser-suspended": "Advertiser suspended",
};

const count = (value: number): string => value.toLocaleString("en-US");
const host = (url: string): string => { try { return new URL(url).host; } catch { return url; } };

export function ActiveAds() {
  const { token } = useAuth();
  const [ads, setAds] = useState<ActiveAd[] | null>(null);
  const [countedAt, setCountedAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const found = await apiFetch<{ countedAt: number; ads: ActiveAd[] }>({ path: "/admin/active-ads", token: await token() });
    if (found.ok) { setAds(found.value.ads); setCountedAt(found.value.countedAt); setError(null); }
    else setError(MESSAGES[found.error]);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    void load();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    const timer = globalThis.setInterval(refresh, 60_000);
    return () => globalThis.clearInterval(timer);
  }, [load]);

  const showing = ads?.filter((ad) => ad.blocked === null) ?? [];
  const left = showing.reduce((total, ad) => total + BigInt(ad.leftMicros), 0n);

  return (
    <>
      <div className="adm-behaviour-head">
        <p className="muted">Campaigns advertisers have set live, and the cards each can show. Partner networks and house ads are under Ad networks.</p>
        <button type="button" className="btn btn-small btn-outline" onClick={() => void load()} disabled={loading}>{loading ? "Counting…" : "Refresh"}</button>
      </div>

      {error !== null && <div className="notice" data-tone="error" role="alert">Could not load active ads. {error}{ads !== null && " Showing the last loaded list."}</div>}

      {ads === null ? (
        error === null && <AdminLoader label="Loading active ads" />
      ) : (
        <>
          <AdminSummary {...(countedAt === null ? {} : { countedAt })} items={[
            { label: "Showing now", value: showing.length, hint: `of ${count(ads.length)} live campaigns` },
            { label: "Held back", value: ads.length - showing.length, hint: "live, but nothing to show", ...(ads.length - showing.length > 0 ? { tone: "warn" as const } : {}) },
            { label: "Budget left", value: <span className="money">{money(left.toString())}</span>, hint: "across campaigns showing now" },
            { label: "Views", value: count(ads.reduce((total, ad) => total + ad.campaign.impressions, 0)), hint: "verified, lifetime" },
          ]} />

          {ads.length === 0 ? (
            <section className="card adm-safety-section"><p className="muted">No campaign is live. Cards in sponsored slots come from the ad networks and house ads.</p></section>
          ) : (
            <ul className="adm-active-ads">
              {ads.map((ad) => {
                const approved = ad.creatives.filter((creative) => creative.status === "approved");
                const lead = approved[0] ?? ad.creatives[0];
                return (
                  <li key={ad.campaign.campaignId} className="card adm-active-ad" data-blocked={ad.blocked ?? undefined}>
                    <div className="adm-active-ad-head">
                      <span className="adm-active-ad-logo" aria-hidden="true">{(lead?.advertiser ?? ad.advertiserName).slice(0, 1).toUpperCase()}</span>
                      <span className="adm-active-ad-title">
                        <strong>{lead?.headline ?? ad.campaign.name}</strong>
                        <small className="muted">{ad.advertiserName} · {ad.campaign.name}{lead === undefined ? "" : ` · ${host(lead.clickUrl)}`}</small>
                      </span>
                      <span className="adm-active-ad-state">{ad.blocked === null ? "Showing" : BLOCKED[ad.blocked]}</span>
                    </div>
                    {lead?.body !== null && lead?.body !== undefined && <p className="adm-active-ad-body">{lead.body}</p>}
                    <dl className="adm-active-ad-figures">
                      <div><dt>Rate</dt><dd><span className="money">{money(ad.campaign.cpmMicros)}</span> / 1,000 views</dd></div>
                      <div><dt>Spent</dt><dd>{moneyProgress(ad.campaign.spentMicros)} of <span className="money">{money(ad.campaign.budgetMicros)}</span></dd></div>
                      <div><dt>Views</dt><dd>{count(ad.campaign.impressions)}</dd></div>
                      <div><dt>Clicks</dt><dd>{count(ad.campaign.clicks)}{ad.campaign.impressions > 0 && <small className="muted"> {((ad.campaign.clicks / ad.campaign.impressions) * 100).toFixed(1)}%</small>}</dd></div>
                      <div><dt>Cards</dt><dd>{approved.length} approved{ad.creatives.length > approved.length ? `, ${ad.creatives.length - approved.length} waiting` : ""}</dd></div>
                      <div><dt>Project tags</dt><dd>{ad.campaign.targetTags.filter((tag) => !tag.startsWith("geo:")).map(projectLabel).join(" or ") || "No filter"}</dd></div>
                <div><dt>Regions</dt><dd>{ad.campaign.targetTags.filter((tag) => tag.startsWith("geo:")).map((tag) => tag.slice(4)).join(", ") || "Worldwide"}</dd></div>
                    </dl>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}
