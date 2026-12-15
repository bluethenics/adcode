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

1. **Get your link.** Sign in to ADCode 3.1 and open **Settings → ADCode account → Invite and earn**. You can also use [Invites on your dashboard](/dashboard#invites).
2. **Send it.** Choose **Copy link** or share the link through X, Threads or email.
3. **Link the invitation.** Ask your friend to sign in, open **Invite and earn**, paste the code or link into **Invite code or link** and choose **Add**. They have 14 days from the day they created their account.
4. **Check your balance.** For 365 days you get **10% of what ADCode earns** from that person’s eligible ad views. The amount depends on the views that qualify.

## What it costs the people you invite

Joining through your link is free. ADCode pays your share from its own revenue. Invited developers keep every cent of theirs. [AI plans and credits](/pricing) work the same way for everyone.

## The fine print, briefly

- A code has to be added within 14 days of an account being made, and each account can only have one.
- Test views, ADCode's own adverts, and accounts that are suspended earn no share.
- Inviting yourself - with a second account or a reset editor - does not pay; we reverse it.
- You can show or hide your first name on the invite page in **Invite and earn**.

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
            <h1 style={{ fontSize: "clamp(30px, 4.2vw, 46px)" }}>Invite a developer or advertiser.</h1>
            <p style={{ marginTop: 16 }}>
              Find your link in <Link href="/dashboard#invites">your dashboard</Link> or in the{" "}
              <Link href="/versions">desktop app</Link>.
            </p>
          </header>
          <BringAnAdvertiser />
          <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(BODY) }} />
        </div>
      </section>
    </>
  );
}

function BringAnAdvertiser() {
  return (
    <section className="invite-ads" aria-labelledby="invite-ads-title">
      <div className="invite-ads-copy">
        <p className="invite-ads-kicker">The bigger reward</p>
        <h2 id="invite-ads-title">Bring an advertiser, earn 5% of what they spend for a year.</h2>
        <p>
          The tools you already use are made by companies that sell to developers. Send one your advertiser
          link. If it advertises through it, 5% of everything it spends on views lands in your balance, every
          day, for 365 days. It comes out of ADCode&apos;s share, so the company pays nothing extra.
        </p>
        <MatchOffer variant="inline" className="invite-ads-match" />
        <div className="adv-actions">
          <AdvertiseLink placement="invite-advertiser-link" className="adv-primary" href="/dashboard#refer">
            Get my advertiser link <Icon node={ArrowRight} />
          </AdvertiseLink>
          <AdvertiseLink placement="invite-advertiser-preview" className="adv-secondary" href="/advertisers">
            What they will see <Icon node={ArrowUpRight} />
          </AdvertiseLink>
        </div>
      </div>
      <div className="invite-ads-example">
        <h3>Example with the same spend each month</h3>
        <dl>
          <div>
            <dt>Monthly spend on views</dt>
            <dd>$1,000</dd>
          </div>
          <div>
            <dt>Your 5% share each month</dt>
            <dd>$50</dd>
          </div>
          <div>
            <dt>Your share over 12 months</dt>
            <dd>$600</dd>
          </div>
        </dl>
        <p>Your actual share depends on what the advertiser spends.</p>
      </div>
    </section>
  );
}
