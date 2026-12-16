import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { CampaignPreview } from "@/components/advertisers/CampaignPreview";
import { TargetingExplorer } from "@/components/advertisers/TargetingExplorer";
import { NetworkBand } from "@/components/advertisers/NetworkStats";
import { bonusViews, offerDollars, offerEnds, offerTerms } from "@/lib/advertiserOffer";
import { readAdvertiserOffer, readNetworkStats } from "@/lib/advertiserReads";
import { ADVERTISER_FAQ, FLOOR, publishable } from "@/lib/advertisers";
import { breadcrumbs, faqPage } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { ECONOMICS, TEAM, formatMicros } from "@/lib/site";
import "./advertisers.css";

export const metadata: Metadata = pageMetadata({
  path: "/advertisers",
  title: "Advertise to developers building with AI",
  socialTitle: "Advertise in ADCode",
  description: `Preview a sponsored card and estimate a campaign at ${FLOOR.block} per ${FLOOR.views} verified views. Target by project and country, then track clicks and spend.`,
});

export const revalidate = 60;

const sampleViews = 12_480;
const sampleSpend = formatMicros((BigInt(sampleViews) * ECONOMICS.cpmMicros) / 1_000n, 2);
export default async function AdvertisersPage() {
  const [stats, offer] = await Promise.all([readNetworkStats(), readAdvertiserOffer()]);
  // The match is answered only while it runs, so the page never explains an offer it would not honour.
  const faq =
    offer === null
      ? ADVERTISER_FAQ
      : [
          ...ADVERTISER_FAQ.slice(0, 2),
          {
            q: "How does the first-deposit match work?",
            a: `Your first deposit of ${offerDollars(offer.minimumMicros)} or more gets ${offerDollars(offer.bonusMicros)} of extra ad credit, added the moment the payment settles. ${offerTerms(offer)}`,
          },
          ...ADVERTISER_FAQ.slice(2),
        ];

  return (
    <>
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "Advertise", path: "/advertisers" },
        ])}
      />
      <JsonLd data={faqPage(faq)} />
      <CampaignPreview initial={stats} />
      <div className="ac-notes">
        <div className="ac-links" id="start">
          <AdvertiseLink placement="advertisers-hero" href="/portal/campaigns/new">
            Start a campaign
          </AdvertiseLink>
          <a href="/advertisers/guide">Plan your first campaign</a>
          <a href="/portal">Advertiser workspace</a>
          <a href="/advertisers/media-kit">Media kit</a>
          <a href="/advertisers/api">API and MCP</a>
          <a href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">
            Talk to the team
          </a>
        </div>
        {offer && (
          <div className="ac-match">
            <strong>
              First deposit matched. Add {offerDollars(offer.minimumMicros)}, get{" "}
              {offerDollars(offer.bonusMicros)} more in ad credit.
            </strong>
            <p>
              Up to {bonusViews(offer).toLocaleString("en-US")} more verified views at the standard rate
              {offerEnds(offer) ? " " + offerEnds(offer) : ""}.
            </p>
            <details>
              <summary>Offer terms</summary>
              <p>{offerTerms(offer)}</p>
            </details>
          </div>
        )}
        <details id="targeting">
          <summary>Target by project and country</summary>
          <div className="adv-page">
            <TargetingExplorer />
          </div>
        </details>
        {publishable(stats) && (
          <details>
            <summary>Audience and activity</summary>
            <div className="adv-page">
              <NetworkBand initial={stats} />
            </div>
          </details>
        )}
        <section className="reader-split advertiser-steps" aria-labelledby="campaign-basics">
          <h2 id="campaign-basics">How delivery works</h2>
          <ol className="reader-list">
            <li>
              <h3>Choose your audience</h3>
              <p>
                Choose a project type, such as Mobile, or a technology, such as React. A targeted campaign
                needs at least one matching project tag. Any country filter you set must also match.
              </p>
            </li>
            <li>
              <h3>Review the placement</h3>
              <p>
                Preview the headline and destination before you fund the campaign. In ADCode 3.1 for desktop,
                a sponsored card appears in the corner of chat. Developers can turn off project matching
                or all sponsored cards.
              </p>
            </li>
            <li>
              <h3>Measure results</h3>
              <p>
                Compare verified views, clicks and spend with the signups from your tagged link.{" "}
                <a href="/advertisers/guide">See an example campaign and budget</a>.
              </p>
            </li>
          </ol>
        </section>
        <details id="report">
          <summary>See a campaign report</summary>
          <p>
            Sample campaign with illustrative figures. The workspace reports views, clicks and spend as
            receipts arrive.
          </p>
          <dl className="campaign-report">
            <div>
              <dt>Verified views</dt>
              <dd>{sampleViews.toLocaleString("en-US")}</dd>
            </div>
            <div>
              <dt>Clicks</dt>
              <dd>187</dd>
            </div>
            <div>
              <dt>Spent</dt>
              <dd>{sampleSpend}</dd>
            </div>
            <div>
              <dt>Budget</dt>
              <dd>$50</dd>
            </div>
          </dl>
          <AdvertiseLink placement="advertisers-report" href="/portal/campaigns/new">
            Start a campaign
          </AdvertiseLink>
        </details>
        <h2 id="faq">Advertiser questions</h2>
        {faq.map((item) => (
          <details key={item.q}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
        <div className="ac-links">
          <AdvertiseLink placement="advertisers-closing" href="/portal/campaigns/new">
            Start a campaign
          </AdvertiseLink>
          <a href="/invite">Refer an advertiser</a>
          <a href="/support">Ask about advertising</a>
        </div>
      </div>
    </>
  );
}
