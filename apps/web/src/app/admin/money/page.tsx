"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AdminShell, AdminTabs } from "@/components/AdminShell";
import { Withdrawals } from "../_sections/Withdrawals";
import "@/components/adminSafety.css";
import { PayoutCorridors } from "../_sections/PayoutCorridors";
import { EarningReviews } from "../_sections/EarningReviews";

const TABS = [
  { id: "payouts", label: "Payouts" },
  { id: "review", label: "Earnings review" },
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
  countries: {
    title: "Payout countries",
    subtitle: "Eligible destinations and the bank fields each one needs.",
  },
};

function MoneyBody() {
  const params = useSearchParams();
  const router = useRouter();
  const requested = params.get("tab") ?? "payouts";
  const q = params.get("q") ?? "";

  // Old bookmarks for advertiser tabs now live in the dedicated Advertising hub (/admin/ads).
  useEffect(() => {
    if (requested === "invites") {
      router.replace("/admin/growth?tab=terms");
      return;
    }
    if (requested === "advertisers" || requested === "active" || requested === "behaviour") {
      const suffix = q ? `&q=${encodeURIComponent(q)}` : "";
      router.replace(`/admin/ads?tab=${requested}${suffix}`);
    }
  }, [requested, q, router]);

  const tab: TabId = TABS.some((candidate) => candidate.id === requested)
    ? (requested as TabId)
    : "payouts";

  return (
    <AdminShell title={HEADS[tab].title} subtitle={HEADS[tab].subtitle} tab={tab}>
      <AdminTabs base="/admin/money" active={tab} tabs={[...TABS]} />
      {/* `key` re-reads a fresh jump-box query rather than keeping a stale search. */}
      {tab === "payouts" && <Withdrawals key={q} initialQuery={q} />}
      {tab === "review" && <EarningReviews />}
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
