"use client";

import type { ComponentProps } from "react";
import Link from "@/components/IntentLink";
import { trackWebsiteEvent } from "@/lib/websiteAnalytics";

/**
 * A link into the advertiser funnel that records where it was clicked.
 *
 * The site-wide click listener already counts any link to /advertisers or the campaign
 * builder as `advertise_click`, but only by page. With a dozen ways in on some pages, the
 * question worth answering is which one an advertiser actually used: the hero, the price
 * table, the footer band. `placement` is that answer, and `data-tracked` stops the listener
 * counting the same click twice.
 */
export function AdvertiseLink({ placement, value = 0, onClick, ...props }: ComponentProps<typeof Link> & { placement: string; value?: number }) {
  return (
    <Link
      {...props}
      data-tracked=""
      onClick={(event) => {
        trackWebsiteEvent("advertise_click", value, undefined, placement);
        onClick?.(event);
      }}
    />
  );
}
