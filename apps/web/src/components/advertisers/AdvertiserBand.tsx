"use client";

import { usePathname } from "next/navigation";
import { ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import { FLOOR } from "@/lib/advertisers";
import { AdvertiseLink } from "./AdvertiseLink";

const SKIP = [
  /^\/$/,
  /^\/advertisers(\/|$)/,
  /^\/portal(\/|$)/,
  /^\/admin(\/|$)/,
  /^\/sponsored(\/|$)/,
  /^\/desktop-sign-in/,
  /^\/email-preview/,
  /^\/loader-preview/,
  /^\/login-preview/,
];

export function AdvertiserBand() {
  const pathname = usePathname();
  if (SKIP.some((pattern) => pattern.test(pathname))) return null;

  return (
    <aside className="ac-advertise" aria-label="For advertisers">
      <div className="marketplace-wrap">
        <strong>Reach developers in ADCode.</strong>
        <span>
          {FLOOR.block} per {FLOOR.views} verified views.
        </span>
        <AdvertiseLink placement="footer-band-learn" href="/advertisers">
          Preview a card <Icon node={ArrowUpRight} />
        </AdvertiseLink>
        <AdvertiseLink placement="footer-band" href="/portal/campaigns/new">
          Start a campaign <Icon node={ArrowUpRight} />
        </AdvertiseLink>
      </div>
    </aside>
  );
}
