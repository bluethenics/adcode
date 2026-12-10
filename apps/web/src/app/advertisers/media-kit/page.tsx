import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { SponsoredToastPreview } from "@/components/SponsoredToastPreview";
import { AsciiScene } from "@/components/ascii/AsciiScene";
import { AsciiWorld } from "@/components/ascii/AsciiWorld";
import { MAP_REGIONS } from "@/components/ascii/world";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { NetworkBand } from "@/components/advertisers/NetworkStats";
import { PrintButton } from "@/components/advertisers/PrintButton";
import { MatchOffer } from "@/components/advertisers/MatchOffer";
import { AdvertiserQuote } from "@/components/advertisers/AdvertiserQuote";
import { readAdvertiserOffer, readNetworkStats } from "@/lib/advertiserReads";
import { FLOOR, TARGET_GROUPS, budgetExamples } from "@/lib/advertisers";
import { breadcrumbs } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { ECONOMICS, TEAM, url } from "@/lib/site";
import "../advertisers.css";
import "./media-kit.css";

export const metadata: Metadata = pageMetadata({
  path: "/advertisers/media-kit",
  title: "ADCode media kit: audience, ad format, prices and targeting",
  socialTitle: "The ADCode media kit",
  description: `Everything a sign-off needs about advertising on ADCode on one printable page: the live audience, the native card, ${FLOOR.block} per ${FLOOR.views} verified views, stack and country targeting, and how a view is counted.`,
});

/** The live figures are read at most once a minute, then refreshed in the browser. */
export const revalidate = 60;

/* The same made-up brand as the advertiser page: a real one would read as an endorsement. */
const EXAMPLE = {
  brand: "Tracewell",
  headline: "Find the line that broke prod",
  body: "Error tracking that opens the failing commit for you. Free for small teams.",
};

/** The facts a buyer copies into an approval request, each one something the server enforces. */
const GLANCE: readonly { term: string; detail: string }[] = [
  { term: "Price", detail: `${FLOOR.block} flat per ${FLOOR.views} verified views (${FLOOR.cpm} CPM)` },
  { term: "Minimum spend", detail: "$1. No contract and no setup fee" },
  { term: "Delivery", detail: "Equal priority for every active advertiser — no bidding" },
  { term: "A billed view", detail: "Four seconds on screen in a focused editor, with a receipt the server checks" },
  { term: "Frequency", detail: `At most ${ECONOMICS.adsPerHourStandard} cards an hour per developer at the default setting` },
  { term: "Placements", detail: "The desktop app on Windows, macOS and Linux, and the browser editor" },
  { term: "Launch", detail: "Self-serve, in about five minutes" },
  { term: "Review", detail: "A person checks a new advertiser's first ads, usually within a day" },
];

const CARD_SPEC: readonly { term: string; detail: string }[] = [
  { term: "Brand name", detail: "Up to 40 characters" },
  { term: "Headline", detail: "Up to 80 characters" },
  { term: "Supporting line", detail: "Optional, up to 160 characters" },
  { term: "Logo", detail: "Yours, drawn beside the brand name" },
  { term: "Link", detail: "Any https address. UTM parameters pass through untouched" },
  { term: "Versions", detail: "Up to three, sharing one budget" },
  { term: "Themes", detail: "Drawn natively in the editor's light and dark themes" },
];

const SAFETY: readonly { title: string; body: string }[] = [
  { title: "Nothing personal leaves the device", body: "Targeting uses generic tags picked on the developer's machine. No source code, file names or personal data reach the ad server." },
  { title: "Hidden windows cost nothing", body: "A card in a minimised or background window never bills, and neither does one whose receipt is missing or replayed." },
  { title: "Budgets the server enforces", body: "A campaign stops the moment its budget is spent. It cannot overspend, and unspent credit stays in your balance." },
  { title: "Measured on your side too", body: "Clicks land on your own link with your UTM parameters, so your analytics count them the way they count everything else." },
];

/** An address as it reads on paper: no scheme. */
const bare = (address: string): string => address.replace(/^https?:\/\//, "").replace(/\/$/, "");

export default async function MediaKitPage() {
  const [stats, offer] = await Promise.all([readNetworkStats(), readAdvertiserOffer()]);
  const examples = budgetExamples([25, 100, 500, 1000]);

  return (
    <div className="adv-page mk-page">
      <JsonLd data={breadcrumbs([{ name: "Home", path: "/" }, { name: "Advertise", path: "/advertisers" }, { name: "Media kit", path: "/advertisers/media-kit" }])} />

      <header className="mk-head adv-wrap">
        <p className="adv-eyebrow">ADCode media kit</p>
        <h1>Advertise inside the editor developers build in.</h1>
        <p className="mk-lede">
          What a sign-off needs, on one page: who sees the card, what it looks like, what it costs, how a view is
          counted and how to start. Save it as a PDF, or forward the link.
        </p>
        <div className="adv-actions mk-actions">
          <PrintButton className="adv-primary" />
          <AdvertiseLink placement="media-kit-head" className="adv-secondary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
          <a className="adv-secondary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></a>
        </div>
      </header>

      <section className="mk-section adv-wrap" aria-labelledby="mk-glance-title">
        <h2 id="mk-glance-title"><span className="mk-num" aria-hidden="true">01</span> At a glance</h2>
        <dl className="mk-facts">
          {GLANCE.map((fact) => (
            <div key={fact.term}>
              <dt>{fact.term}</dt>
              <dd>{fact.detail}</dd>
            </div>
          ))}
        </dl>
        <MatchOffer initial={offer} variant="panel" className="mk-match" />
        <AdvertiserQuote variant="compact" className="mk-quote" />
      </section>

      <section className="mk-section adv-wrap" aria-labelledby="mk-audience-title">
        <h2 id="mk-audience-title"><span className="mk-num" aria-hidden="true">02</span> The audience</h2>
        <p className="mk-copy">
          Developers who write code in ADCode, a free AI code editor paid for by the card you would buy. They see it in
          the tool they work in, not in a feed or an inbox, and half of every verified view is credited to the developer
          who saw it.
        </p>
        {stats === null ? (
          <p className="mk-note">Live audience figures appear here once the network passes the size we publish at.</p>
        ) : (
          <NetworkBand initial={stats} />
        )}
      </section>

      <section className="mk-section adv-wrap mk-split" aria-labelledby="mk-card-title">
        <div>
          <h2 id="mk-card-title"><span className="mk-num" aria-hidden="true">03</span> The card</h2>
          <p className="mk-copy">One native card in the corner of the editor, and the only sponsored thing on screen while it shows.</p>
          <dl className="mk-spec">
            {CARD_SPEC.map((row) => (
              <div key={row.term}>
                <dt>{row.term}</dt>
                <dd>{row.detail}</dd>
              </div>
            ))}
          </dl>
        </div>
        <figure className="mk-card-figure">
          <div className="mk-card-frame">
            <SponsoredToastPreview brand={EXAMPLE.brand} headline={EXAMPLE.headline} body={EXAMPLE.body} logo={null} />
          </div>
          <figcaption>The card as developers see it. Example brand.</figcaption>
        </figure>
      </section>

      <section className="mk-section adv-wrap mk-split" aria-labelledby="mk-price-title">
        <div>
          <h2 id="mk-price-title"><span className="mk-num" aria-hidden="true">04</span> Prices</h2>
          <p className="mk-copy">
            Every active advertiser pays the same flat rate of {FLOOR.block} per {FLOOR.views} verified views
            and rotates with equal priority — there is no bidding or auction. You set a total budget, and credits
            you do not spend stay in your balance.
          </p>
        </div>
        <table className="mk-table">
          <caption>What a budget buys at the flat rate</caption>
          <thead>
            <tr><th scope="col">Budget</th><th scope="col">Verified views</th></tr>
          </thead>
          <tbody>
            {examples.map((row) => (
              <tr key={row.budget}>
                <th scope="row" className="money">{row.budget}</th>
                <td>{row.views.toLocaleString("en-US")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mk-section adv-wrap" aria-labelledby="mk-target-title">
        <h2 id="mk-target-title"><span className="mk-num" aria-hidden="true">05</span> Targeting</h2>
        <p className="mk-copy">Pick the contexts your product is for and the regions you sell in. Leave both open to reach every developer.</p>
        <div className="mk-target">
          <div className="mk-target-lists">
            {TARGET_GROUPS.map((group) => (
              <div key={group.group}>
                <h3>{group.group}</h3>
                <p>{group.tags.map(([, label]) => label).join(", ")}</p>
              </div>
            ))}
            <div>
              <h3>Regions</h3>
              <p>{MAP_REGIONS.map((region) => region.label).join(", ")}, or any list of countries.</p>
            </div>
          </div>
          <div className="ascii-panel mk-map">
            <AsciiWorld selected={[]} />
          </div>
        </div>
      </section>

      <section className="mk-section adv-wrap mk-split" aria-labelledby="mk-view-title">
        <div>
          <h2 id="mk-view-title"><span className="mk-num" aria-hidden="true">06</span> How a view is counted</h2>
          <p className="mk-copy">
            A view bills only when every check passes: the card was drawn, the editor window was focused, the card stayed on
            screen for four seconds, and the receipt reached the server. Anything else is free.
          </p>
        </div>
        <figure className="ascii-panel mk-checks">
          <AsciiScene scene="checks" label="A checklist that ticks itself: card drawn, window focused, four seconds on screen, receipt synced, then billed. Hidden windows and missing receipts are never billed." />
        </figure>
      </section>

      <section className="mk-section adv-wrap" aria-labelledby="mk-safety-title">
        <h2 id="mk-safety-title"><span className="mk-num" aria-hidden="true">07</span> Safety and measurement</h2>
        <ul className="mk-safety">
          {SAFETY.map((item) => (
            <li key={item.title}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="mk-section mk-close adv-wrap" aria-labelledby="mk-start-title">
        <h2 id="mk-start-title"><span className="mk-num" aria-hidden="true">08</span> Starting</h2>
        <p className="mk-copy">
          Build the whole campaign first: audience, card, budget, review. You sign in only to launch it. For a larger launch,
          book thirty minutes with the founder.
        </p>
        <div className="adv-actions mk-actions">
          <AdvertiseLink placement="media-kit-close" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
          <a className="adv-secondary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></a>
        </div>
        <p className="mk-print-only">Start a campaign: {bare(url("/portal/campaigns/new"))}. Book a call: {bare(TEAM.bookingUrl)}</p>
      </section>
    </div>
  );
}
