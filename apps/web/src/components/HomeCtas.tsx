"use client";

import { ArrowDown, ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import Link from "@/components/IntentLink";
import { WEB_VERSION_URL } from "@/lib/site";
import { leadPlacement, type HeroLead } from "@/lib/siteHome";
import { trackWebsiteEvent } from "@/lib/websiteAnalytics";

/**
 * The home page's two ways in. With the live setting ('browser') this renders exactly what the
 * page always had: "Open ADCode in browser" filled and first, "Get the desktop app" beside it.
 * 'desktop' swaps their order and styles, nothing else. Each press is recorded with its place
 * and the lead it was shown under, for Admin > Analytics > Conversion.
 */
export function HomeCtas({ place, lead }: { place: "hero" | "closing"; lead: HeroLead }) {
  const placement = leadPlacement(place, lead);
  const browser = (
    <a key="browser" href={WEB_VERSION_URL} className={lead === "browser" ? "marketplace-primary" : "marketplace-secondary"} data-tracked
      onClick={() => trackWebsiteEvent("web_app_open", 0, undefined, placement)}>
      Open ADCode in browser <Icon node={ArrowUpRight} />
    </a>
  );
  const desktop = (
    <Link key="desktop" href="/versions" className={lead === "desktop" ? "marketplace-primary" : "marketplace-secondary"} data-tracked
      onClick={() => trackWebsiteEvent("desktop_app_click", 0, undefined, placement)}>
      Get the desktop app <Icon node={ArrowDown} />
    </Link>
  );
  return <div className="hero-install">
    <div className="marketplace-hero-actions">
      {lead === "desktop" ? [desktop, browser] : [browser, desktop]}
    </div>
    <p className="hero-install-note">Build online, or use the desktop app for local projects.</p>
  </div>;
}
