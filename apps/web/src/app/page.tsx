import { Icon } from "@/components/Icon";
import { ArrowDown, ArrowUpRight } from "lucide";
import type { Metadata } from "next";
import { StickyInstall } from "@/components/StickyInstall";
import { LandingBidBuilder } from "@/components/LandingBidBuilder";
import { LiveImpressionsCounter } from "@/components/LiveImpressionsCounter";
import { AppShowcase } from "@/components/AppShowcase";
import { ModeShowcase } from "@/components/ModeShowcase";
import { LiveAgentsShowcase } from "@/components/LiveAgentsShowcase";
import { LiveRecording } from "@/components/LiveRecording";
import { Partners } from "@/components/Partners";
import { DocsShowcase } from "@/components/DocsShowcase";
import { AboutUs } from "@/components/AboutUs";
import { HomeMotion } from "@/components/HomeMotion";
import Link from "@/components/IntentLink";
import { HomeFaq } from "@/components/HomeFaq";
import { Buck } from "@/components/buck/Buck";
import { HomeNewFeatures } from "@/components/HomeNewFeatures";
import { FreePlan } from "@/components/FreePlan";
import { JsonLd } from "@/components/JsonLd";
import { FAQ, faqPage } from "@/lib/schema";
import { comparisons, landingPath } from "@/lib/landings";
import { pageMetadata } from "@/lib/seo";
import { AsciiField } from "@/components/ascii/AsciiField";
import { AsciiScene } from "@/components/ascii/AsciiScene";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { EarlyAdvantage } from "@/components/advertisers/EarlyAdvantage";
import { MatchOffer } from "@/components/advertisers/MatchOffer";
import { SITE, SOURCE, WEB_VERSION_URL } from "@/lib/site";
import { AdvertiserQuote } from "@/components/advertisers/AdvertiserQuote";
import "./home-art.css";

export const metadata: Metadata = pageMetadata({
  path: "/",
  title: { absolute: SITE.name + " - a free AI code editor that pays you to use it" },
  socialTitle: SITE.name + " - " + SITE.tagline,
  description:
    "A full IDE with AI agents, real terminals and git - free forever. An occasional sponsored card funds it, and half of that ad revenue is credited to you.",
});

export default function Home() {
  return (
    <div className="marketplace-home home-redesign home-art">
      <JsonLd data={faqPage(FAQ)} />
      <HomeMotion />
      <a className="skip-link" href="#marketplace-main">Skip to content</a>
      <section className="marketplace-hero studio-hero" id="earn">
        <div className="marketplace-wrap" id="marketplace-main">
          <div className="studio-hero-top">
            <div className="marketplace-hero-copy">
              <h1><span>Free AI coding.</span> <span>Ads pay for it.</span></h1>
              <p>A code editor with agents, a terminal and Git, in your browser. Half of eligible ad revenue is credited to you.</p>
              <WebFirstActions />
              <ul className="hero-proof" aria-label="Start building online"><li>Free AI included</li><li>No download needed</li><li>No credit card</li></ul>
            </div>
          </div>
          <AppShowcase />
          <Partners />
        </div>
      </section>
      <ModeShowcase />
      <HomeNewFeatures />
      <FreePlan />
      <section className="home-share home-split marketplace-wrap" aria-labelledby="share-heading" data-home-reveal>
        <header className="home-split-head">
          <h2 id="share-heading">Every sponsored view is split down the middle.</h2>
          <p>An occasional sponsored card keeps ADCode free. Half of eligible ad revenue is credited to you, and every credit is on record.</p>
        </header>
        <div className="home-split-halves">
          <div className="home-split-half home-split-yours">
            <strong className="home-split-figure">50<span>%</span></strong>
            <span className="home-split-who">Yours</span>
            <p>Of eligible ad revenue, credited per verified view and listed in your Earnings.</p>
          </div>
          <div className="home-split-half">
            <strong className="home-split-figure">50<span>%</span></strong>
            <span className="home-split-who">ADCode&apos;s</span>
            <p>Keeps the editor, its free AI and its servers running.</p>
          </div>
        </div>
        <figure className="ascii-panel home-share-flow">
          <AsciiScene scene="flow" label="A coin travels from an advertiser, through ADCode, to the developer who saw the card: half of every verified view is credited to the developer." />
        </figure>
        <div className="home-split-foot">
          <Buck mood="idle" size={48} interactive greet="earning" hoverMood="earning" reactTo=".home-split-foot" label="Buck, with the coin you earn. Tap him." className="home-share-buck" />
          <p>Earnings depend on eligible views and advertiser demand.</p>
          <LiveImpressionsCounter />
          <Link className="home-text-link" href="/earn-while-you-code">How earnings work <Icon node={ArrowUpRight} /></Link>
        </div>
      </section>
      <details className="home-agent-details marketplace-wrap">
        <summary><span><span className="marketplace-eyebrow">Explore at your own pace</span><strong>See the agents at work.</strong></span><span className="home-details-toggle" aria-hidden="true">+</span></summary>
        <LiveAgentsShowcase /><LiveRecording />
      </details>
      <AboutUs />
      <HomeFaq />
      <section className="closing-cta marketplace-wrap" data-home-reveal>
        <AsciiField />
        <Buck mood="greeting" size={96} interactive greet="dancing" hoverMood="proud" reactTo=".closing-cta" label="Buck, cheering you on. Tap him." />
        <p className="marketplace-eyebrow">Your next chapter</p>
        <h2>Make the thing you keep imagining.</h2>
        <p>A full editor. Free AI. Space to see what you can do.</p>
        <WebFirstActions />
      </section>
      <section className="marketplace-bid" id="advertise">
        <div className="marketplace-wrap">
          <div className="home-advertiser-intro" data-home-reveal>
            <header>
              <p className="marketplace-eyebrow">Advertise on ADCode</p>
              <h2>Good tools meet<br />the right people.</h2>
              <p>Reach developers as they build. Start from <strong>$1 per 500 verified impressions.</strong></p>
              <MatchOffer />
              {/* What brings a company to buy, in the order it asks: can I afford to try, will the right people see it, will they really see it, how fast. */}
              <ul className="home-adv-points">
                <li>No minimum spend and no contract</li>
                <li>Target the languages, tools and countries you sell to</li>
                <li>Billed only after four seconds on screen in a focused editor</li>
                <li>Self-serve, live in about five minutes</li>
              </ul>
              <AdvertiserQuote variant="compact" className="home-adv-quote" />
              <div className="home-adv-actions">
                <Link className="home-link-button home-link-button-strong" href="/advertisers">Start advertising <Icon node={ArrowUpRight} /></Link>
                <AdvertiseLink placement="home-media-kit" className="home-text-link" href="/advertisers/media-kit">Read the media kit <Icon node={ArrowUpRight} /></AdvertiseLink>
              </div>
            </header>
            <figure className="ascii-panel home-adv-stage">
              <AsciiScene scene="stage" label="An animation of the ADCode editor: code is typed, a sponsored card slides into the corner, stays on screen for four seconds, and is counted as one verified view." />
              <figcaption>Where your card appears, and when it bills. Example brand.</figcaption>
            </figure>
          </div>
          <EarlyAdvantage />
          {/* Open from the start: the bid builder answers "what would it cost me", which is the question that brings an advertiser this far. */}
          <details className="home-campaign-details" open>
            <summary><span><strong>Create your first campaign</strong><span>Set your bid and preview your ad.</span></span><span className="home-details-toggle" aria-hidden="true">+</span></summary>
            <LandingBidBuilder />
            <section className="marketplace-principles" aria-label="How ADCode advertising works"><div className="marketplace-wrap"><p><span>01</span><strong>Verified attention</strong><small>Only a real, eligible view can bill.</small></p><p><span>02</span><strong>Second-price auction</strong><small>Win at your maximum; often pay less.</small></p><p><span>03</span><strong>Checked on submit</strong><small>Automated checks run before a card can serve.</small></p></div></section>
          </details>
          <p className="home-adv-refer">Not your budget? <Link href="/invite">Introduce a company that sells to developers</Link> and earn 5% of what it spends for a year.</p>
        </div>
      </section>
      <section className="home-resources marketplace-wrap" aria-labelledby="resources-heading">
        <div className="home-resources-intro"><div><p className="marketplace-eyebrow">When you need a hand</p><h2 id="resources-heading">A guide for the next step.</h2></div><Link className="home-text-link" href="/docs">Open the docs <Icon node={ArrowUpRight} /></Link></div>
        <details className="home-resource-details"><summary>Explore guides, comparisons, and source code <span className="home-details-toggle" aria-hidden="true">+</span></summary>
          <DocsShowcase />
          <div className="home-comparisons"><p>Compare your editor</p><nav aria-label="Editor comparisons">{comparisons().map((page) => <Link className="home-text-link" key={page.slug} href={landingPath(page)}>{page.comparison?.subject.replace(/ \(formerly .*\)$/, "")} <Icon node={ArrowUpRight} /></Link>)}</nav></div>
          <div className="home-source-links"><Link className="home-text-link" href="/free-ai-code-editor">Explore the free editor <Icon node={ArrowUpRight} /></Link><a className="home-text-link" href={SOURCE.repo} target="_blank" rel="noopener noreferrer">View on GitHub <Icon node={ArrowUpRight} /></a><Link className="home-text-link" href="/contribute">Contribute to ADCode <Icon node={ArrowUpRight} /></Link></div>
        </details>
      </section>
      <StickyInstall webFirst />
    </div>
  );
}

function WebFirstActions() {
  return <div className="hero-install">
    <div className="marketplace-hero-actions">
      <a href={WEB_VERSION_URL} className="marketplace-primary">Open ADCode in browser <Icon node={ArrowUpRight} /></a>
      <Link href="/versions" className="marketplace-secondary">Get the desktop app <Icon node={ArrowDown} /></Link>
    </div>
    <p className="hero-install-note">Build online, or use the desktop app for local projects.</p>
  </div>;
}
