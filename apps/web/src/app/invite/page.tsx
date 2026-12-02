import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { JsonLd } from "@/components/JsonLd";
import { renderMarkdown } from "@/lib/markdown";
import { breadcrumbs } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { ArrowRight, ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { MatchOffer } from "@/components/advertisers/MatchOffer";

export const metadata: Metadata = pageMetadata({
  path: "/invite",
  title: "Invite & earn",
  socialTitle: "Invite & earn: get a share of what ADCode makes from the people you bring",
  description:
    "Invite people to ADCode and earn for a year: 10% of ADCode's ad earnings from invited users and 5% of invited advertisers' spend. See how referrals work.",
});

/*
 * The programme in plain words, for anyone who saw a "Built with ADCode" line, a friend's
 * post, or the card in the editor and wants to know what it is before trusting it. The
 * numbers here are the published terms (`/terms#invites`); the live ones are in the editor.
 */
const BODY = `
## How it works

1. **Get your link.** In ADCode, open **Invite & earn** - from the Invite friends row in the Vibe sidebar, from the Earnings panel, or by typing "invite" in the command palette. Signed in on this site? It is on your [dashboard](/dashboard#invites) too.
2. **Send it.** Copy it, or post it on X or Threads, or email it, from the same panel.
3. **They install ADCode.** The invite page copies your invite as their download starts, and ADCode picks it up by itself the first time it opens. If it asks, they paste the code shown on the page.
4. **You earn for a year.** For 365 days you get **10% of what ADCode earns from the ads they see**. It lands in your balance the day after, like your own ad earnings, and you withdraw it the same way.

## What it costs the people you invite

Nothing. Your share comes out of ADCode's half of the ad revenue. They keep every cent of theirs, the AI is just as free, and nothing about ADCode is different for them.

## The fine print, briefly

- A code has to be added within 14 days of an account being made, and each account can only have one.
- Test views, ADCode's own adverts, and accounts that are suspended earn no share.
- Inviting yourself - with a second account or a reset editor - does not pay; we reverse it.
- Your invite page can show your first name, or not. You choose in Invite & earn.

The full terms are in [Terms, under Invites](/terms). What invites read and store is in the [privacy policy](/privacy).
`;

export default function InvitePage() {
  return (
    <>
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "Invite & earn", path: "/invite" },
        ])}
      />
      <section className="band">
        <div className="wrap">
          <header className="page-header">
            <p className="eyebrow">Invite &amp; earn</p>
            <h1 style={{ fontSize: "clamp(30px, 4.2vw, 46px)" }}>Bring people to ADCode. Earn from what they bring in.</h1>
            <p style={{ marginTop: 16 }}>
              Haven&apos;t got ADCode yet? <Link href="/versions">Install it</Link> - your invite link is waiting inside.
            </p>
          </header>
          <BringAnAdvertiser />
          <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(BODY) }} />
        </div>
      </section>
    </>
  );
}

/*
 * The larger of the two rewards, and the one that brings ADCode the most: a company found by
 * somebody who already uses its tool. Given a panel of its own rather than a paragraph, with
 * the arithmetic drawn out, because "5% of their spend" means little until it is a number.
 */
function BringAnAdvertiser() {
  return (
    <section className="invite-ads" aria-labelledby="invite-ads-title">
      <div className="invite-ads-copy">
        <p className="invite-ads-kicker">The bigger reward</p>
        <h2 id="invite-ads-title">Bring an advertiser, earn 5% of what they spend for a year.</h2>
        <p>
          The tools you already use are made by companies that sell to developers. Send one your advertiser link. If it
          advertises through it, 5% of everything it spends on views lands in your balance, every day, for 365 days. It
          comes out of ADCode&apos;s share, so the company pays nothing extra.
        </p>
        <MatchOffer variant="inline" className="invite-ads-match" />
        <div className="adv-actions">
          <AdvertiseLink placement="invite-advertiser-link" className="adv-primary" href="/dashboard#refer">Get my advertiser link <Icon node={ArrowRight} /></AdvertiseLink>
          <AdvertiseLink placement="invite-advertiser-preview" className="adv-secondary" href="/advertisers">What they will see <Icon node={ArrowUpRight} /></AdvertiseLink>
        </div>
      </div>
      <pre className="invite-ads-flow" aria-label="An example: a company you invite spends $1,000 a month on views, and $50 of it is credited to you each month, $600 over the year.">
        {"  you ── your link ──▶ "}<span className="invite-ads-hot">a company that sells to developers</span>{"\n"}
        {"                           │\n"}
        {"                           │ spends "}<span className="invite-ads-hot">$1,000</span>{" a month on views\n"}
        {"                           ▼\n"}
        {"  your balance ◀──── 5% = "}<span className="invite-ads-money">$50 a month</span>{"\n"}
        {"                           "}<span className="invite-ads-money">$600 over the year</span>
      </pre>
    </section>
  );
}
