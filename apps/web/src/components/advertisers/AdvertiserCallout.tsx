import { ArrowRight, ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "./AdvertiseLink";
import { MatchOffer } from "./MatchOffer";
import { TEAM } from "@/lib/site";

/*
 * What a company that sells to developers should hear on each kind of page. The footer band
 * says the general thing at the foot of every page; this says the page's own thing in the
 * middle of it, where the reader still is.
 */
const COPY = {
  compare: {
    kicker: "Selling to developers?",
    title: "The people reading comparisons pick tools for a living.",
    body: "Put your product in a native card inside ADCode, beside the code they are writing. Paid per verified view, from $1 per 500 views, with no minimum and no contract.",
  },
  guide: {
    kicker: "For companies that sell to developers",
    title: "Be the tool they find while they build.",
    body: "Sponsored cards sit in the editor's chat, in the developer's own theme. You set the languages, tools and countries, and pay only for views that were really seen.",
  },
  docs: {
    kicker: "Building a developer tool?",
    title: "Your card can sit beside the code people write here.",
    body: "Target the languages and frameworks your product serves. A view bills only after four seconds on screen in a focused editor, from $1 per 500 views.",
  },
  pricing: {
    kicker: "Why the editor costs nothing",
    title: "Advertisers pay for developers' attention, and developers keep half.",
    body: "If your company sells to developers, your card can be one of them. Start with any budget from $1, and stop whenever you like.",
  },
  download: {
    kicker: "For companies that sell to developers",
    title: "Every download is a developer who might need your product.",
    body: "Reach them inside the editor they just installed, with a native card that pays per verified view. Live in about five minutes.",
  },
  models: {
    kicker: "Sell an API, a model or a dev tool?",
    title: "Reach the developers choosing between them.",
    body: "People who read model pages are deciding what to build with. Target by language, tool and country, and pay from $1 per 500 verified views.",
  },
  support: {
    kicker: "Questions about advertising?",
    title: "Talk to a person before you spend anything.",
    body: "Book a short call about targeting, budgets or creative, or start a campaign now with any budget from $1. Unused credit stays in your balance.",
  },
  community: {
    kicker: "Your company can support this too",
    title: "Advertising is what keeps ADCode free and its developers paid.",
    body: "A card in the editor reaches people who write code every day, pays them half of every verified view, and costs you from $1 per 500 views.",
  },
  tokens: {
    kicker: "Sell to developers who build with AI?",
    title: "The people buying AI tokens are shipping with it right now.",
    body: "Put your API, tool or service in a native card inside the editor they are using. Paid per verified view, from $1 per 500 views, and you can stop whenever you like.",
  },
  status: {
    kicker: "Be one of the tools they depend on",
    title: "Developers check this page because their work runs on their tools.",
    body: "A card in ADCode reaches them while they code, targeted by language, tool and country, from $1 per 500 verified views.",
  },
  legal: {
    kicker: "Advertising on ADCode",
    title: "Simple terms for advertisers, too.",
    body: "Pay only for verified views, keep unused credit in your balance, and stop whenever you like. Start with any budget from $1.",
  },
} as const;

export type CalloutTopic = keyof typeof COPY;

const W = 22;
const line = (text: string) => `│ ${text.padEnd(W - 1)}│`;

/**
 * A compact "advertise here" panel for the middle of a page: the page's own reason, the
 * first-deposit match while it runs, and the two ways in. The small ASCII card beside it is
 * the product itself, drawn the way the editor shows it.
 */
export function AdvertiserCallout({ topic }: { topic: CalloutTopic }) {
  const copy = COPY[topic];
  return (
    <aside className="adv-callout" aria-label="Advertise on ADCode" data-reveal>
      <div>
        <p className="adv-callout-kicker">{copy.kicker}</p>
        <p className="adv-callout-title">{copy.title}</p>
        <p className="adv-callout-body">{copy.body}</p>
        <MatchOffer variant="inline" className="adv-callout-match" />
        <div className="adv-actions">
          {topic === "support" ? (
            <AdvertiseLink placement={`callout-${topic}`} className="adv-primary" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">Book a call <Icon node={ArrowUpRight} /></AdvertiseLink>
          ) : (
            <AdvertiseLink placement={`callout-${topic}`} className="adv-primary" href="/portal/campaigns/new">Start a campaign <Icon node={ArrowRight} /></AdvertiseLink>
          )}
          <AdvertiseLink placement={`callout-${topic}-learn`} className="adv-secondary" href={topic === "support" ? "/portal/campaigns/new" : "/advertisers"}>
            {topic === "support" ? "Start a campaign" : "How it works"} <Icon node={ArrowUpRight} />
          </AdvertiseLink>
        </div>
      </div>
      <pre className="adv-callout-card" aria-hidden="true">
        {`┌─ Sponsored ${"─".repeat(W - 12)}┐\n`}
        {"│ "}<span className="adv-callout-brand">■ Your brand</span>{`${" ".repeat(W - 1 - 12)}│\n`}
        {`${line("Your line, in their")}\n`}
        {"│ editor."}<span className="adv-callout-cursor">▌</span>{`${" ".repeat(W - 1 - 8)}│\n`}
        {`${line("")}\n`}
        {`${line("Learn more ->")}\n`}
        {`└${"─".repeat(W)}┘\n`}
        <span className="adv-callout-paid">{"  √ verified view  $0.002"}</span>
      </pre>
    </aside>
  );
}
