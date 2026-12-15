"use client";

import { ArrowDown, ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import Link from "@/components/IntentLink";
import { WEB_VERSION_URL } from "@/lib/site";
import { leadPlacement, type HeroLead } from "@/lib/siteHome";
import { trackWebsiteEvent } from "@/lib/websiteAnalytics";

export function HomeCtas({
  place,
  lead,
  children,
}: {
  place: "hero" | "closing";
  lead: HeroLead;
  children?: React.ReactNode;
}) {
  const placement = leadPlacement(place, lead);
  const primary = children ? "ac-btn" : "marketplace-primary";
  const secondary = children ? "textbtn" : "marketplace-secondary";
  const browser = (
    <a
      key="browser"
      href={WEB_VERSION_URL}
      className={lead === "browser" ? primary : secondary}
      data-tracked
      onClick={() => trackWebsiteEvent("web_app_open", 0, undefined, placement)}
    >
      {children ? "Open in browser" : "Open ADCode in browser"} <Icon node={ArrowUpRight} />
    </a>
  );
  const desktop = (
    <Link
      key="desktop"
      href="/versions"
      className={lead === "desktop" ? primary : secondary}
      data-tracked
      onClick={() => trackWebsiteEvent("desktop_app_click", 0, undefined, placement)}
    >
      Get the desktop app <Icon node={ArrowDown} />
    </Link>
  );
  if (children) {
    return (
      <div className="studio-entry">
        <div className="ac-row ac-actions">
          {lead === "desktop" ? desktop : browser}
          {children}
        </div>
        <div className="studio-alternate">{lead === "desktop" ? browser : desktop}</div>
      </div>
    );
  }
  return (
    <div className="hero-install">
      <div className="marketplace-hero-actions">
        {lead === "desktop" ? [desktop, browser] : [browser, desktop]}
      </div>
      {place === "hero" && (
        <p className="hero-install-note">Build online, or use the desktop app for local projects.</p>
      )}
    </div>
  );
}
