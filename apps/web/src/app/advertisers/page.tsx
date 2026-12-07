import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight, FileText } from "lucide";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { SponsoredToastPreview } from "@/components/SponsoredToastPreview";
import { AsciiBars } from "@/components/ascii/AsciiBars";
import { AsciiDiff, type DiffLine } from "@/components/ascii/AsciiDiff";
import { AsciiField } from "@/components/ascii/AsciiField";
import { AsciiScene } from "@/components/ascii/AsciiScene";
import { NetworkBand, ReachHeadline } from "@/components/advertisers/NetworkStats";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { CampaignCalculator } from "@/components/advertisers/CampaignCalculator";
import { CardPlayground } from "@/components/advertisers/CardPlayground";
import { ClearingPrice } from "@/components/advertisers/ClearingPrice";
import { EarlyAdvantage } from "@/components/advertisers/EarlyAdvantage";
import { MatchOffer } from "@/components/advertisers/MatchOffer";
import { offerDollars, offerTerms } from "@/lib/advertiserOffer";
import { readAdvertiserOffer, readNetworkStats } from "@/lib/advertiserReads";
import { StickyAdvertise } from "@/components/advertisers/StickyAdvertise";
import { TargetingExplorer } from "@/components/advertisers/TargetingExplorer";
import { ADVERTISER_FAQ, FLOOR, MARKET, MARKET_CHECKED, budgetExamples } from "@/lib/advertisers";
import { breadcrumbs, faqPage } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { ECONOMICS, TEAM, WEB_VERSION_URL } from "@/lib/site";
import "./advertisers.css";
import { AdvertiserQuote } from "@/components/advertisers/AdvertiserQuote";

export const metadata: Metadata = pageMetadata({
  path: "/advertisers",
  title: "Advertise to developers inside their code editor, from $1",
  socialTitle: "Advertise on ADCode: a native card in the editor developers build in",
  description: `Put a native sponsored card in front of developers inside a free AI code editor. Target their stack and country, pay only for verified views from ${FLOOR.block} per ${FLOOR.views}, and go live in minutes with no minimum and no contract.`,
});

/** The live figures are read at most once a minute, then refreshed in the browser. */
export const revalidate = 60;

/*
 * The example card. A made-up brand, because a real one would read as an endorsement;
 * the markup is the real one, from `SponsoredToastPreview`, which mirrors the editor.
 */
const EXAMPLE = {
  brand: "Tracewell",
  headline: "Find the line that broke prod",
  body: "Error tracking that opens the failing commit for you. Free for small teams.",
};

/*
 * Why advertisers buy, in the order they ask: can I afford to try it, will the right people
 * see it, will they actually see it, and can I trust what I am billed. Written as a diff
 * against the usual way of buying developer ads, because that is the comparison a reader is
 * already making.
 */
const WHY: readonly DiffLine[] = [
  { sign: "-", text: "A $1,000 minimum before you learn whether the message works" },
  { sign: "+", text: "Start from $1. Test a line for the price of a coffee" },
  { sign: "-", text: "Banners in a sidebar that eyes have learned to skip" },
  { sign: "+", text: "One native card inside the editor, the only ad on screen" },
  { sign: "-", text: "Paying for impressions from hidden tabs and bots" },
  { sign: "+", text: "Pay only after four seconds on screen in a focused window" },
  { sign: "-", text: "Targeting a job title somebody typed years ago" },
  { sign: "+", text: "Targeting the language the developer is writing in" },
  { sign: "-", text: "Insertion orders, media plans and a sales call" },
  { sign: "+", text: "Self-serve, live in about five minutes, pause any time" },
];

const REASONS: readonly { title: string; body: string }[] = [
  { title: "You pay for attention, not fetches", body: "A view bills only after four seconds on screen in a focused editor, and only once its receipt syncs. Hidden windows and expired cards cost nothing." },
  { title: "Second-price auction", body: "Set a maximum. When you win a slot you pay just enough to beat the next bid." },
  { title: "Developers are paid to see you", body: `Half of every verified view is credited to the developer who saw it, ${ECONOMICS.revSharePercent}% on the ledger. Your card is the reason their editor is free.` },
  { title: "Nothing about them to leak", body: "Targeting uses 45 generic tags picked on the device. No source code, file names or personal data reach the ad server." },
  { title: "A person checks new advertisers", body: "Cards pass automated checks on submit, and a new advertiser's first ads are looked at by a person, so the cards beside yours are real too." },
  { title: "Budgets the server enforces", body: "A campaign stops the moment its budget is spent. It cannot overspend, and unspent credit stays yours." },
];

const PLACEMENTS: readonly { name: string; detail: string; kind: "desktop" | "browser"; bar: string }[] = [
  { name: "Desktop app", detail: "Windows, macOS and Linux", kind: "desktop", bar: "ADCode" },
  { name: "Browser editor", detail: "No install, same card", kind: "browser", bar: new URL(WEB_VERSION_URL).host },
];

/** A few lines of ordinary code behind the card, so the mock reads as an editor at work. */
const EDITOR_LINES = `export async function deploy(env: Env) {
  const build = await bundle("./src");
  await upload(build, env.bucket);
  return verify(env.url);
}`;

/*
 * The sample workspace mirrors the real portal's overview (Views, Clicks, Spent), with
 * made-up figures that obey the real price: 12,480 verified views at the $2 floor CPM is
 * $24.96. Labelled as a sample on the page, because a number that looks measured is a claim.
 */
const SAMPLE = {
  views: 12_480,
  clicks: 187,
  spent: "$24.96",
  budget: "$50",
  daily: [1210, 1480, 1630, 1890, 1720, 2160, 2390],
} as const;

function sparkline(values: readonly number[], width = 320, height = 88): string {
  const max = Math.max(...values);
  const min = Math.min(...values);
  return values
    .map((value, index) => {
      const x = (index / (values.length - 1)) * width;
      const y = height - 6 - ((value - min) / (max - min || 1)) * (height - 12);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/** The portal's four steps, in its own words, so the page promises exactly what the builder asks. */
const LAUNCH: readonly { title: string; body: string }[] = [
  { title: "Audience", body: "Every developer, or only those in the languages, frameworks and tools you pick. Worldwide, or only the countries you sell in." },
  { title: "Your ad", body: "A destination link, your logo and one line. Up to three versions that share the budget." },
  { title: "Budget", body: `Any total from $1, and a maximum bid from ${FLOOR.block} per ${FLOOR.views} views. It stops the moment the budget is spent.` },
  { title: "Review and launch", body: "See every ad in the desktop app and the browser editor, with the views your budget buys. Cards pass automated checks on submit, and a person looks at a new advertiser's first ads, usually within a day, so every developer sees ads that are real." },
];

export default async function AdvertisersPage() {
  const [stats, offer] = await Promise.all([readNetworkStats(), readAdvertiserOffer()]);
  // The match is answered only while it runs, so the page never explains an offer it would not honour.
  const faq = offer === null ? ADVERTISER_FAQ : [
    ...ADVERTISER_FAQ.slice(0, 2),
    { q: "How does the first-deposit match work?", a: `Your first deposit of ${offerDollars(offer.minimumMicros)} or more gets ${offerDollars(offer.bonusMicros)} of extra ad credit, added the moment the payment settles. ${offerTerms(offer)}` },
    ...ADVERTISER_FAQ.slice(2),
  ];
  const examples = budgetExamples();

  return (
    <div className="adv-page">
      <JsonLd data={breadcrumbs([{ name: "Home", path: "/" }, { name: "Advertise", path: "/advertisers" }])} />
      <JsonLd data={faqPage(faq)} />

      <section className="adv-hero adv-wrap" id="adv-hero">
        <div className="adv-hero-copy">
          <p className="adv-eyebrow">Advertise on ADCode</p>
          <ReachHeadline initial={stats} />
          <p className="adv-hero-lede">A native card inside a free AI code editor. Pay only for verified views, from {FLOOR.block} per {FLOOR.views}.</p>
          <MatchOffer initial={offer} />
          <div className="adv-actions">
            <AdvertiseLink placement="advertisers-hero" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
            <a className="adv-secondary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></a>
          </div>
        </div>
        <figure className="adv-hero-stage ascii-panel">
          <AsciiScene
            scene="stage"
            label="An animation of the ADCode editor: code is typed, a sponsored card slides into the corner, stays on screen for four seconds, and is counted as one verified view."
          />
          <figcaption>Where your card appears, and when it bills. Example brand.</figcaption>
        </figure>
      </section>

      <div className="adv-wrap adv-livezone">
        <EarlyAdvantage />
        <NetworkBand initial={stats} />
      </div>

      <section className="adv-why adv-wrap" id="why" aria-labelledby="adv-why-title" data-reveal>
        <div className="adv-why-copy">
          <h2 id="adv-why-title">Developer ads, minus the parts that waste your budget.</h2>
          <p>Developers ignore banners, block trackers and never answer a cold email. They do look at the editor they work in all day.</p>
        </div>
        <AsciiDiff file="developer-ads.diff" lines={WHY} label="How advertising on ADCode differs from the usual way of buying developer ads" />
      </section>

      <div className="adv-wrap"><AdvertiserQuote /></div>

      <section className="adv-market adv-wrap" aria-labelledby="adv-market-title" data-reveal>
        <h2 id="adv-market-title">What it costs to find out.</h2>
        <div className="adv-market-grid">
          <AsciiBars
            caption="Smallest campaign you can run"
            unit="Minimum spend"
            rows={[
              { label: "ADCode", value: 1, display: "$1", ours: true },
              ...MARKET.map((row) => ({ label: row.name, value: row.minimum ?? 0, display: row.minimumText, unknown: row.minimum === null })),
            ]}
          />
          <AsciiBars
            caption="Published price per 1,000 views"
            unit="CPM"
            rows={[
              { label: "ADCode floor", value: 2, display: `${FLOOR.cpm} CPM`, ours: true },
              { label: "EthicalAds, all developers", value: 3.1, display: "$3.10 CPM" },
              { label: "EthicalAds, US, UK, CA, AU", value: 5.25, display: "$5.25 CPM" },
            ]}
          />
        </div>
        <p className="adv-sources">
          Other networks&apos; figures are what they publish, checked {MARKET_CHECKED}:{" "}
          {MARKET.map((row, index) => (
            <span key={row.name}>
              <a href={row.source} target="_blank" rel="noopener noreferrer">{row.name}</a>
              {index < MARKET.length - 1 ? ", " : "."}
            </span>
          ))}{" "}
          EthicalAds is self-serve; daily.dev and Carbon quote through their teams.
        </p>
      </section>

      <section className="adv-format adv-wrap" id="format" aria-labelledby="adv-format-title" data-reveal>
        <div className="adv-format-copy">
          <h2 id="adv-format-title">One card. Full attention.</h2>
          <p>There is no feed to scroll past and no banner blindness. Your card is the only sponsored thing on screen, shown in the editor developers keep open all day.</p>
          <ul className="adv-facts">
            <li><strong>Your logo, your line, your link</strong><span>Rendered natively in light and dark, so it reads like part of the tool.</span></li>
            <li><strong>Desktop app and browser</strong><span>The same card serves on Windows, macOS, Linux and the web editor.</span></li>
            <li><strong>Paced, never spammy</strong><span>At most {ECONOMICS.adsPerHourStandard} cards an hour at the default setting, so each one is noticed.</span></li>
          </ul>
        </div>
        {/* Both places the card serves, shown rather than described. The card is the real markup. */}
        <div className="adv-placements">
          {PLACEMENTS.map((placement) => (
            <figure className="adv-placement" key={placement.name}>
              <div className="adv-window" data-kind={placement.kind} aria-hidden="true">
                <div className="adv-window-bar">
                  <i /><i /><i />
                  <span>{placement.bar}</span>
                </div>
                <div className="adv-window-body">
                  <pre>{EDITOR_LINES}</pre>
                  <div className="adv-window-card">
                    <SponsoredToastPreview brand={EXAMPLE.brand} headline={EXAMPLE.headline} body={EXAMPLE.body} logo={null} />
                  </div>
                </div>
              </div>
              <figcaption><strong>{placement.name}</strong><span>{placement.detail}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="adv-try adv-wrap" id="try" aria-labelledby="adv-try-title" data-reveal>
        <h2 id="adv-try-title">Write your card. See it in the editor.</h2>
        <p className="adv-section-lede">Type it here and watch it render. Continue, and the builder opens with your card already in it.</p>
        <CardPlayground />
      </section>

      <section className="adv-targeting adv-wrap" id="targeting" aria-labelledby="adv-targeting-title" data-reveal>
        <h2 id="adv-targeting-title">Target the stack, not a persona.</h2>
        <p className="adv-section-lede">Pick the contexts your product is for, and the countries you sell in. Your card serves only to developers working in them, or to everyone if you leave them all off.</p>
        <TargetingExplorer />
      </section>

      <section className="adv-pricing adv-wrap" id="pricing" aria-labelledby="adv-pricing-title" data-reveal>
        <div className="adv-pricing-lead">
          <h2 id="adv-pricing-title">Priced so you can try it today.</h2>
          <p className="adv-price"><strong className="money">{FLOOR.block}</strong> per {FLOOR.views} verified views</p>
          <p>That is a {FLOOR.cpm} CPM, with no minimum spend, no contract and no setup fee. Credits you do not use stay in your balance.</p>
          <ClearingPrice />
          <MatchOffer initial={offer} variant="panel" />
          <table className="adv-budget">
            <caption>What a budget buys at the floor bid</caption>
            <thead><tr><th scope="col">Budget</th><th scope="col">Verified views</th></tr></thead>
            <tbody>
              {examples.map((row) => (
                <tr key={row.budget}><th scope="row" className="money">{row.budget}</th><td>{row.views.toLocaleString("en-US")}</td></tr>
              ))}
            </tbody>
          </table>
          <AdvertiseLink placement="advertisers-pricing" className="adv-primary adv-pricing-cta" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
        </div>
        <CampaignCalculator />
      </section>

      <section className="adv-trust adv-wrap" id="trust" aria-labelledby="adv-trust-title" data-reveal>
        <h2 id="adv-trust-title">Built so every dollar reaches a person.</h2>
        <div className="adv-trust-scenes">
          <figure className="ascii-panel">
            <AsciiScene scene="checks" label="What counts as a billed view: the card is drawn, the editor window is focused, the card stays on screen for four seconds, and the receipt syncs. A hidden window or a missing receipt is never billed." />
            <figcaption>What a view has to pass before it bills.</figcaption>
          </figure>
          <figure className="ascii-panel">
            <AsciiScene scene="auction" label="An example second-price auction: three bids arrive, the highest wins and pays just over the second bid, never more than its own maximum." />
            <figcaption>The highest bid wins and pays just over the next one.</figcaption>
          </figure>
        </div>
        <ol className="adv-reasons-list">
          {REASONS.map((reason) => <li key={reason.title}><h3>{reason.title}</h3><p>{reason.body}</p></li>)}
        </ol>
      </section>

      <section className="adv-console adv-wrap" aria-labelledby="adv-console-title" data-reveal>
        <div className="adv-console-copy">
          <h2 id="adv-console-title">Run it from one workspace.</h2>
          <p>Views, clicks and spend for every campaign, day by day. Pause, raise the budget or swap the card whenever you like.</p>
        </div>
        <figure className="adv-console-frame">
          <div className="adv-console-app" aria-hidden="true">
            <nav className="adv-console-nav">
              <strong>Advertiser</strong>
              <span data-active="true">Overview</span>
              <span>Campaigns</span>
              <span>Credits</span>
            </nav>
            <div className="adv-console-main">
              <dl className="adv-console-kpis">
                <div><dt>Views</dt><dd>{SAMPLE.views.toLocaleString("en-US")}</dd></div>
                <div><dt>Clicks</dt><dd>{SAMPLE.clicks.toLocaleString("en-US")}</dd></div>
                <div><dt>Spent</dt><dd className="money">{SAMPLE.spent}</dd></div>
              </dl>
              <div className="adv-console-chart">
                <span>Views, 7 days</span>
                <svg viewBox="0 0 320 88" preserveAspectRatio="none"><polyline points={sparkline(SAMPLE.daily)} /></svg>
              </div>
              <div className="adv-console-row">
                <span className="adv-console-name">{EXAMPLE.brand} · launch week</span>
                <span className="adv-console-pill">Active</span>
                <span>{SAMPLE.spent} of {SAMPLE.budget}</span>
              </div>
            </div>
          </div>
          <figcaption>Sample campaign with illustrative figures, priced at the {FLOOR.cpm} floor CPM.</figcaption>
        </figure>
      </section>

      <section className="adv-launch adv-wrap" id="start" aria-labelledby="adv-launch-title" data-reveal>
        <h2 id="adv-launch-title">Live in about five minutes.</h2>
        <ol>
          {LAUNCH.map((step, index) => (
            <li key={step.title}>
              <span className="adv-launch-meter" aria-hidden="true">[{"■".repeat(index + 1)}{"·".repeat(LAUNCH.length - index - 1)}]</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className="adv-actions adv-launch-cta">
          <AdvertiseLink placement="advertisers-steps" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
          <p>Build the whole campaign first. You sign in only to launch it.</p>
        </div>
      </section>

      <section className="adv-kit adv-wrap" aria-labelledby="adv-kit-title" data-reveal>
        <div>
          <h2 id="adv-kit-title">Need a sign-off first?</h2>
          <p>The media kit puts the live audience, the card, prices, targeting and safety on one page you can forward or save as a PDF.</p>
        </div>
        <div className="adv-actions">
          <a className="adv-secondary" href="/advertisers/media-kit"><Icon node={FileText} /> Open the media kit</a>
          <a className="adv-secondary" href="/advertisers/api"><Icon node={FileText} /> API and MCP for your team</a>
        </div>
      </section>

      <section className="adv-faq adv-wrap" aria-labelledby="adv-faq-title" data-reveal>
        <h2 id="adv-faq-title">Questions advertisers ask</h2>
        <div>
          {faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}<span aria-hidden="true">+</span></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="adv-closing" id="adv-closing" aria-labelledby="adv-closing-title">
        <AsciiField />
        <div className="adv-wrap adv-closing-inner">
          <h2 id="adv-closing-title">Planning a larger launch?</h2>
          <p>Talk through budgets, targeting and timing with the founder. Thirty minutes, no pitch deck required.</p>
          <div className="adv-actions">
            <AdvertiseLink placement="advertisers-closing" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
            <a className="adv-secondary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></a>
          </div>
          <p className="adv-returning">Already advertising? <a href="/portal">Open your advertiser workspace</a></p>
        </div>
      </section>

      <StickyAdvertise after="adv-hero" until="adv-closing" offer={offer} />
    </div>
  );
}
