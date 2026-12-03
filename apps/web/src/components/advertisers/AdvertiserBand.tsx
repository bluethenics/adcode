"use client";

import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUpRight } from "lucide";
import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { AsciiField } from "@/components/ascii/AsciiField";
import { AsciiScene } from "@/components/ascii/AsciiScene";
import { Rolling, useNetworkStats } from "@/components/advertisers/NetworkStats";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { MatchOffer } from "./MatchOffer";
import { AdvertiserQuote } from "./AdvertiserQuote";

/*
 * Pages that already are the advertiser offer, or are an app rather than a page to read.
 * The sponsored card page is framed inside the editor; it hides the footer itself.
 */
/* The home page is skipped too: its own #advertise section is this band at full size. */
const SKIP = [/^\/$/, /^\/advertisers(\/|$)/, /^\/portal(\/|$)/, /^\/admin(\/|$)/, /^\/sponsored(\/|$)/, /^\/desktop-sign-in/, /^\/email-preview/, /^\/loader-preview/, /^\/login-preview/];

/**
 * The way in for advertisers, at the foot of every public page.
 *
 * Most people who will ever buy a card arrive here as a developer reading something else:
 * a comparison, a docs page, the pricing table. One band, the same everywhere, means none of
 * those pages is a dead end for somebody whose job is selling to developers. The audience
 * figure is the live one, behind the same traction gate as the advertiser page; without it
 * the band states no number.
 */
export function AdvertiserBand() {
  const pathname = usePathname();
  const { stats } = useNetworkStats(null);
  if (SKIP.some((pattern) => pattern.test(pathname))) return null;

  return (
    <section className="adv-band" aria-labelledby="adv-band-title" data-reveal>
      <AsciiField />
      <div className="adv-band-wrap adv-band-grid">
        <div className="adv-band-copy">
          <p className="adv-band-kicker">For companies that sell to developers</p>
          <h2 id="adv-band-title">
            {stats === null ? (
              <>Put your product in the editor developers build in.</>
            ) : (
              <>Put your product in front of <span className="money"><Rolling value={stats.developers} /></span> developers, inside their editor.</>
            )}
          </h2>
          <p>A native card in ADCode, paid per verified view from $1. No minimum spend, no contract, live in about five minutes.</p>
          <AdvertiserQuote variant="compact" className="adv-band-quote" />
          <MatchOffer />
          <div className="adv-band-actions">
            <AdvertiseLink placement="footer-band" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
            <AdvertiseLink placement="footer-band-learn" className="adv-secondary" href="/advertisers">How it works <Icon node={ArrowUpRight} /></AdvertiseLink>
          </div>
          <p className="adv-band-refer">
            Not your budget? <Link href="/invite">Introduce a company that sells to developers</Link> and earn 5% of what it spends for a year.
          </p>
        </div>
        <div className="adv-band-scene ascii-panel">
          <AsciiScene scene="flow" label="Where the money goes: an advertiser pays for a verified view, ADCode verifies it, and the developer who saw it earns half." />
        </div>
      </div>
    </section>
  );
}
