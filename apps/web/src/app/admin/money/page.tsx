"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminShell, AdminTabs } from "@/components/AdminShell";
import { Withdrawals } from "../_sections/Withdrawals";
import { AdvertisersBody } from "../_sections/Advertisers";
import { AdvertiserOffer } from "../_sections/AdvertiserOffer";
import "@/components/adminSafety.css";
import { PayoutCorridors } from "../_sections/PayoutCorridors";
import { EarningReviews } from "../_sections/EarningReviews";
import { AdvertiserBehaviour } from "../_sections/AdvertiserBehaviour";
import { ActiveAds } from "../_sections/ActiveAds";

const TABS = [
  { id: "payouts", label: "Payouts" },
  { id: "review", label: "Earnings review" },
  { id: "advertisers", label: "Advertisers" },
  { id: "active", label: "Active ads" },
  { id: "behaviour", label: "Advertiser behaviour" },
  { id: "countries", label: "Countries" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const HEADS: Record<TabId, { title: string; subtitle: string }> = {
  payouts: {
    title: "Payouts",
    subtitle: "Review the request, send it through Wise, record the evidence.",
  },
  review: {
    title: "Earnings review",
    subtitle: "Accounts held for looking like ad farming. Clear, trust their domain, or block.",
  },
  advertisers: {
    title: "Advertisers",
    subtitle: "The first deposit match, then accounts, campaigns, balances, and delivery.",
  },
  active: {
    title: "Active ads",
    subtitle: "Every campaign set live, the cards it can show, what it has delivered, and why one shows nothing.",
  },
  behaviour: {
    title: "Advertiser behaviour",
    subtitle: "How far new advertisers get, where most stop, what they choose, and why campaigns stop.",
  },
  countries: {
    title: "Payout countries",
    subtitle: "Eligible destinations and the bank fields each one needs.",
  },
};

function MoneyBody() {
  const params = useSearchParams();
  const router = useRouter();
  const requested = params.get("tab") ?? "payouts";
  // The invite terms used to be a Money tab no sidebar row pointed to; they live in Growth now.
  useEffect(() => {
    if (requested === "invites") router.replace("/admin/growth?tab=terms");
  }, [requested, router]);
  const tab: TabId = TABS.some((candidate) => candidate.id === requested)
    ? (requested as TabId)
    : "payouts";
  const q = params.get("q") ?? "";

  return (
    <AdminShell title={HEADS[tab].title} subtitle={HEADS[tab].subtitle} tab={tab}>
      <AdminTabs base="/admin/money" active={tab} tabs={[...TABS]} />
      {/* `key` re-reads a fresh jump-box query rather than keeping a stale search. */}
      {tab === "payouts" && <Withdrawals key={q} initialQuery={q} />}
      {tab === "review" && <EarningReviews />}
      {tab === "advertisers" && <><AdvertiserOffer /><AdvertisersBody key={q} initialQuery={q} /></>}
      {tab === "active" && <ActiveAds />}
      {tab === "behaviour" && <AdvertiserBehaviour />}
      {tab === "countries" && <PayoutCorridors />}
    </AdminShell>
  );
}

export default function MoneyPage() {
  return (
    <Suspense fallback={null}>
      <MoneyBody />
    </Suspense>
  );
}
