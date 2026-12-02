"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { CopyField } from "@/components/CopyField";
import { apiFetch, type ReferralView } from "@/lib/api";

/**
 * Bringing an advertiser. Every ADCode account has an invite code; this is that code, pointed
 * at the advertiser offer. The share lands in the account's ADCode balance, through the same
 * daily settlement as every other invite.
 *
 * The portal offers it to advertisers ("another company"); the dashboard offers it to
 * developers, who know the companies whose tools they use. Each carries its own tag, so
 * Admin > Growth > Loops counts them apart.
 */
export function ReferAdvertiser({ audience = "advertiser" }: { audience?: "advertiser" | "developer" }) {
  const { token } = useAuth();
  const [view, setView] = useState<ReferralView | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const found = await apiFetch<ReferralView>({ path: "/referrals", token: await token() });
      if (live && found.ok) setView(found.value);
    })();
    return () => {
      live = false;
    };
  }, [token]);

  // Nothing at all rather than an error: this is an offer, not something the portal needs.
  if (view === null) return null;

  const span = view.rates.windowDays === 365 ? "a year" : `${view.rates.windowDays} days`;
  const tag = audience === "advertiser" ? "?for=ads&from=portal" : "?for=ads&from=dashboard-ads";
  return (
    <section className="workspace-section" id="refer" aria-labelledby="refer-title">
      <h2 className="workspace-section-title" id="refer-title">{audience === "advertiser" ? "Refer another advertiser" : "Bring an advertiser"}</h2>
      <div className="ios-card invite-panel">
        <p className="invite-panel-people">
          {audience === "advertiser" ? "Know another company that sells to developers?" : "Use a tool you would recommend? Its makers sell to developers."} When they advertise through your link, you get{" "}
          <strong>{view.rates.advertiserPercent}% of what they spend</strong> for {span}, paid to your ADCode balance.
        </p>
        <CopyField label="Your advertiser invite link" value={`${view.link}${tag}`} />
      </div>
    </section>
  );
}
