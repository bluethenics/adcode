"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AdminShell, AdminTabs } from "@/components/AdminShell";
import { AdHealthPanel } from "../_sections/AdHealthPanel";
import { ActiveAds } from "../_sections/ActiveAds";
import { AdvertisersBody } from "../_sections/Advertisers";
import { AdvertiserOffer } from "../_sections/AdvertiserOffer";
import { AdvertiserBehaviour } from "../_sections/AdvertiserBehaviour";
import "@/components/adminSafety.css";

const TABS = [
  { id: "health", label: "Delivery & health" },
  { id: "active", label: "Active ads" },
  { id: "advertisers", label: "Advertisers" },
  { id: "behaviour", label: "Behaviour" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const HEADS: Record<TabId, { title: string; subtitle: string }> = {
  health: {
    title: "Ad health & delivery",
    subtitle: "Real-time campaign traffic, serve-to-view diagnostics, errors, and Advertiser API health.",
  },
  active: {
    title: "Active ads",
    subtitle: "Every campaign set live, its approved creatives, and whether anything is blocking delivery.",
  },
  advertisers: {
    title: "Advertisers",
    subtitle: "First-deposit match offer, advertiser accounts, funded balances, and per-campaign totals.",
  },
  behaviour: {
    title: "Advertiser behaviour",
    subtitle: "Signup-to-live funnel, checkout drop-off, campaign settings, and why campaigns stop.",
  },
};

function AdsHubBody() {
  const params = useSearchParams();
  const requested = params.get("tab") ?? "health";
  const tab: TabId = TABS.some((candidate) => candidate.id === requested)
    ? (requested as TabId)
    : "health";
  const q = params.get("q") ?? "";

  return (
    <AdminShell title={HEADS[tab].title} subtitle={HEADS[tab].subtitle} tab={tab}>
      <AdminTabs base="/admin/ads" active={tab} tabs={[...TABS]} />
      {tab === "health" && <AdHealthPanel />}
      {tab === "active" && <ActiveAds />}
      {tab === "advertisers" && (
        <>
          <AdvertiserOffer />
          <AdvertisersBody key={q} initialQuery={q} />
        </>
      )}
      {tab === "behaviour" && <AdvertiserBehaviour />}
    </AdminShell>
  );
}

export default function AdminAdsPage() {
  return (
    <Suspense fallback={null}>
      <AdsHubBody />
    </Suspense>
  );
}
