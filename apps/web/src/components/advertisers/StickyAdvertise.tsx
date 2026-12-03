"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { offerHeadline, useAdvertiserOffer } from "@/components/advertisers/MatchOffer";
import type { AdvertiserOfferView } from "@/lib/advertiserOffer";

/**
 * A slim bar that keeps the one action in reach once the hero has scrolled away, and steps
 * aside wherever the page already shows that action large (the hero, the closing section).
 * Watched with IntersectionObserver, not a scroll listener.
 */
export function StickyAdvertise({ after, until, offer: initial = null }: { after: string; until: string; offer?: AdvertiserOfferView | null }) {
  const [shown, setShown] = useState(false);
  const offer = useAdvertiserOffer(initial);

  useEffect(() => {
    const start = document.getElementById(after);
    const end = document.getElementById(until);
    if (start === null) return;
    let pastStart = false;
    let atEnd = false;
    const sync = () => setShown(pastStart && !atEnd);
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === start) pastStart = !entry.isIntersecting && entry.boundingClientRect.top < 0;
        if (entry.target === end) atEnd = entry.isIntersecting;
      }
      sync();
    });
    observer.observe(start);
    if (end !== null) observer.observe(end);
    return () => observer.disconnect();
  }, [after, until]);

  return (
    <div className="adv-sticky" data-shown={shown ? "true" : "false"} aria-hidden={!shown}>
      {offer === null
        ? <p><strong>From $1.</strong> <span>Pay per verified view. Live in about five minutes.</span></p>
        : <p><strong>{offerHeadline(offer)}.</strong> <span>On your first deposit.</span></p>}
      <AdvertiseLink placement="sticky-bar" className="adv-primary" href="/portal/campaigns/new" tabIndex={shown ? undefined : -1}>
        Start a campaign <Icon node={ArrowRight} />
      </AdvertiseLink>
    </div>
  );
}
