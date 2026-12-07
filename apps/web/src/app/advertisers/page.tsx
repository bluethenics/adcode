import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight, BadgeCheck, Coins, Eye, FileText, Gauge, Layers, ShieldCheck, Terminal, Wallet } from "lucide";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { AsciiField } from "@/components/ascii/AsciiField";
import { AsciiScene } from "@/components/ascii/AsciiScene";
import { NetworkBand, ReachHeadline } from "@/components/advertisers/NetworkStats";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { AdvertiserQuote } from "@/components/advertisers/AdvertiserQuote";
import { BuilderTabs } from "@/components/advertisers/BuilderTabs";
import { CampaignCalculator } from "@/components/advertisers/CampaignCalculator";
import { CardPlayground } from "@/components/advertisers/CardPlayground";
import { ClearingPrice } from "@/components/advertisers/ClearingPrice";
import { EarlyAdvantage } from "@/components/advertisers/EarlyAdvantage";
import { HeroStage } from "@/components/advertisers/HeroStage";
import { MatchOffer } from "@/components/advertisers/MatchOffer";
import { PlacementPreview } from "@/components/advertisers/PlacementPreview";
import { SectionTabs, type PageSection } from "@/components/advertisers/SectionTabs";
import { TargetingExplorer } from "@/components/advertisers/TargetingExplorer";
import { HERO_EXAMPLES } from "@/lib/advertiserExamples";
import { offerDollars, offerTerms } from "@/lib/advertiserOffer";
import { readAdvertiserOffer, readNetworkStats } from "@/lib/advertiserReads";
import { ADVERTISER_FAQ, FLOOR, MARKET, MARKET_CHECKED, budgetExamples } from "@/lib/advertisers";
import { breadcrumbs, faqPage } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { ECONOMICS, TEAM } from "@/lib/site";
import "./advertisers.css";

export const metadata: Metadata = pageMetadata({
  path: "/advertisers",
  title: "Advertise to developers inside their code editor, from $1",
  socialTitle: "Advertise on ADCode: a native card in the editor developers build in",
  description: `Put a native sponsored card in front of developers inside a free AI code editor. Target their stack and country, pay only for verified views from ${FLOOR.block} per ${FLOOR.views}, and go live in minutes with no minimum and no contract.`,
});

/** The live figures are read at most once a minute, then refreshed in the browser. */
export const revalidate = 60;

/* The tab bar under the hero: each part of the page, in the order it is read. */
const SECTIONS: readonly PageSection[] = [
  { id: "format", label: "The card" },
  { id: "build", label: "Try the builder" },
  { id: "pricing", label: "Pricing" },
  { id: "trust", label: "Trust" },
  { id: "faq", label: "FAQ" },
];

/* The example card used outside the hero: the first of the hero's made-up brands. */
const EXAMPLE = HERO_EXAMPLES[0];

/* What the card is, in the three facts an advertiser checks before writing one. */
const FORMAT: readonly { icon: typeof Eye; title: string; body: string }[] = [
  { icon: Layers, title: "Your logo, your line, your link", body: "One card, drawn natively in the editor's light and dark themes, with a Visit site button that opens your link, UTM tags untouched." },
  { icon: Eye, title: "The only ad on screen", body: `No feed and no banner row. One card at a time, at most ${ECONOMICS.adsPerHourStandard} an hour at the default setting, so each one is seen.` },
  { icon: Terminal, title: "Desktop app and browser editor", body: "The same card serves on Windows, macOS and Linux, and in the editor that runs in a browser tab." },
];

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
  { title: "Pick who sees it", body: "Every developer, or only those in the languages, frameworks and tools you choose. Worldwide, or only the countries you sell in." },
  { title: "Write the card", body: "Paste your site and the builder drafts it for you: a link, your logo and one line. Up to three versions share the budget." },
  { title: "Set a budget", body: `Any total from $1, and a maximum bid from ${FLOOR.block} per ${FLOOR.views} views. It stops the moment the budget is spent.` },
  { title: "Review and launch", body: "See every ad in the desktop app and the browser editor first. A person checks a new advertiser's first ads, usually within a day." },
];

/* Why a dollar here buys attention, in the order an advertiser worries about it. */
const REASONS: readonly { icon: typeof Eye; title: string; body: string }[] = [
  { icon: Eye, title: "You pay for attention, not fetches", body: "A view bills only after four seconds on screen in a focused editor, and only once its receipt syncs. Hidden windows and expired cards cost nothing." },
  { icon: Gauge, title: "Second-price auction", body: "Set a maximum. When you win a slot you pay just enough to beat the next bid, never more than your own." },
  { icon: Coins, title: "Developers are paid to see you", body: `Half of every verified view is credited to the developer who saw it, ${ECONOMICS.revSharePercent}% on the ledger. Your card is the reason their editor is free.` },
  { icon: ShieldCheck, title: "Nothing about them to leak", body: "Targeting uses 45 generic tags picked on the device. No source code, file names or personal data reach the ad server." },
  { icon: BadgeCheck, title: "A person checks new advertisers", body: "Cards pass automated checks on submit, and a new advertiser's first ads are looked at by a person, so the cards beside yours are real too." },
  { icon: Wallet, title: "Budgets the server enforces", body: "A campaign stops the moment its budget is spent. It cannot overspend, and unspent credit stays yours." },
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

      {/* Hero: the promise on the left, the real card in the real editor on the right. */}
      <section className="adv-hero adv-wrap" id="adv-hero">
        <div className="adv-hero-copy">
          <p className="adv-eyebrow">Advertise on ADCode</p>
          <ReachHeadline initial={stats} />
          <p className="adv-hero-lede">One native card inside a free AI code editor. Pay only for verified views, from {FLOOR.block} per {FLOOR.views}.</p>
          <MatchOffer initial={offer} />
          <div className="adv-actions">
            <AdvertiseLink placement="advertisers-hero" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
            <a className="adv-secondary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></a>
          </div>
        </div>
        <HeroStage />
      </section>

      <SectionTabs sections={SECTIONS} offer={offer} />

      <div className="adv-wrap adv-livezone">
        <EarlyAdvantage />
        <NetworkBand initial={stats} />
      </div>

      {/* The quote: the page's one big statement, with nothing floating over it. */}
      <section className="adv-statement" id="adv-quote" aria-label="Why advertise on ADCode">
        <div className="adv-wrap">
          <AdvertiserQuote variant="spotlight" />
        </div>
      </section>

      {/* Where your card appears */}
      <section className="adv-where adv-wrap" id="format" aria-labelledby="adv-where-title" data-reveal>
        <div className="adv-head">
          <h2 id="adv-where-title">One card. Full attention.</h2>
          <p>In the corner of the editor developers keep open all day, at the size shown here. Switch the place and the theme: the card is the real one.</p>
        </div>
        <PlacementPreview card={{ brand: EXAMPLE.brand, headline: EXAMPLE.headline, body: EXAMPLE.body, logo: null }} animate label="Where your card appears" />
        <ul className="adv-format-facts">
          {FORMAT.map((fact) => (
            <li key={fact.title}>
              <Icon node={fact.icon} size={18} strokeWidth={1.7} />
              <strong>{fact.title}</strong>
              <span>{fact.body}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Try the builder: the portal's own steps, one tab each, nothing to sign up for. */}
      <section className="adv-build adv-wrap" id="build" aria-labelledby="adv-build-title" data-reveal>
        <div className="adv-head">
          <h2 id="adv-build-title">Try the builder before you sign up.</h2>
          <p>The same three steps the real builder asks, working here. You need an account only to launch.</p>
        </div>
        <BuilderTabs label="Try the builder" steps={[
          {
            id: "try",
            label: "Write your card",
            hint: "Your logo, one line and a link",
            content: (
              <>
                <p className="adv-panel-lede">Type it here and watch it render at its real size. Continue, and the builder opens with your card already in it.</p>
                <CardPlayground />
              </>
            ),
          },
          {
            id: "targeting",
            label: "Choose who sees it",
            hint: "Their stack and their country",
            content: (
              <>
                <p className="adv-panel-lede">Target the stack, not a persona. Pick the languages, frameworks and tools your product is for and the countries you sell in, or leave them all off to reach everyone.</p>
                <TargetingExplorer />
              </>
            ),
          },
          {
            id: "start",
            label: "Launch and track",
            hint: "Budget, review and results",
            content: (
              <div className="adv-launch">
                <div className="adv-launch-copy">
                  <h3 className="adv-launch-title">Live in about five minutes.</h3>
                  <ol className="adv-steps">
                    {LAUNCH.map((step) => (
                      <li key={step.title}>
                        <h4>{step.title}</h4>
                        <p>{step.body}</p>
                      </li>
                    ))}
                  </ol>
                  <div className="adv-actions">
                    <AdvertiseLink placement="advertisers-steps" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
                  </div>
                  <p className="adv-launch-note">Build the whole campaign first. You sign in only to launch it.</p>
                </div>
                <figure className="adv-console-frame">
                  <div className="adv-console-app" aria-hidden="true">
                    <nav className="adv-console-nav">
                      <strong><span className="adv-console-logo">{EXAMPLE.brand.slice(0, 1)}</span>{EXAMPLE.brand}</strong>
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
                        <span className="adv-console-name">Launch week</span>
                        <span className="adv-console-pill">Active</span>
                        <span>{SAMPLE.spent} of {SAMPLE.budget}</span>
                      </div>
                    </div>
                  </div>
                  <figcaption>Sample campaign with illustrative figures, priced at the {FLOOR.cpm} floor CPM. Pause, top up or swap the card whenever you like.</figcaption>
                </figure>
              </div>
            ),
          },
        ]} />
      </section>

      {/* Pricing */}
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
        <div className="adv-pricing-side">
          <CampaignCalculator />
          <div className="adv-compare">
            <h3>The smallest campaign you can run</h3>
            <dl>
              <div data-ours="true"><dt>ADCode</dt><dd>$1, self-serve</dd></div>
              {MARKET.map((row) => (
                <div key={row.name}><dt>{row.name}</dt><dd>{row.minimumText}</dd></div>
              ))}
            </dl>
            <p>
              What each network publishes, checked {MARKET_CHECKED}:{" "}
              {MARKET.map((row, index) => (
                <span key={row.name}>
                  <a href={row.source} target="_blank" rel="noopener noreferrer">{row.name}</a>
                  {index < MARKET.length - 1 ? ", " : "."}
                </span>
              ))}
            </p>
          </div>
        </div>
      </section>

      {/* Trust */}
      <section className="adv-trust adv-wrap" id="trust" aria-labelledby="adv-trust-title" data-reveal>
        <div className="adv-head">
          <h2 id="adv-trust-title">Built so every dollar reaches a person.</h2>
          <p>Developer ads are usually sold by the impression, whether anyone looked or not. Here a view has to be seen before it costs you anything.</p>
        </div>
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
        <ul className="adv-reasons-list">
          {REASONS.map((reason) => (
            <li key={reason.title}>
              <Icon node={reason.icon} size={18} strokeWidth={1.7} />
              <h3>{reason.title}</h3>
              <p>{reason.body}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* FAQ, with the media kit and the API beside it for anyone who needs a sign-off. */}
      <section className="adv-faq adv-wrap" id="faq" aria-labelledby="adv-faq-title" data-reveal>
        <div className="adv-faq-side">
          <h2 id="adv-faq-title">Questions advertisers ask</h2>
          <p>Need a sign-off first? The media kit puts the audience, the card, prices, targeting and safety on one page you can forward or save as a PDF.</p>
          <div className="adv-faq-links">
            <a className="adv-secondary" href="/advertisers/media-kit"><Icon node={FileText} /> Open the media kit</a>
            <a className="adv-text-link" href="/advertisers/api">API and MCP for your team <Icon node={ArrowUpRight} /></a>
          </div>
        </div>
        <div className="adv-faq-list">
          {faq.map((item) => (
            <details key={item.q}>
              <summary>{item.q}<span aria-hidden="true">+</span></summary>
              <p>{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Closing */}
      <section className="adv-closing" id="adv-closing" aria-labelledby="adv-closing-title">
        <AsciiField />
        <div className="adv-wrap adv-closing-inner">
          <h2 id="adv-closing-title">Your first card can be live this afternoon.</h2>
          <p>Start with a dollar and see what developers click. Planning a larger launch? Talk budgets, targeting and timing with the founder: thirty minutes, no pitch deck.</p>
          <div className="adv-actions">
            <AdvertiseLink placement="advertisers-closing" className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
            <a className="adv-secondary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></a>
          </div>
          <p className="adv-returning">Already advertising? <a href="/portal">Open your advertiser workspace</a></p>
        </div>
      </section>
    </div>
  );
}
