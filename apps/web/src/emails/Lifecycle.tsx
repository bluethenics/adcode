import { Body, Button, Column, Container, Head, Heading, Hr, Html, Link, Preview, Row, Section, Text, render } from "react-email";
import {
  LIFECYCLE_KINDS, lifecycleActionUrl, lifecycleUnsubscribeUrl,
  type LifecycleJob, type LifecycleKind, type LifecycleOffer, type LifecycleRenderInput,
} from "@adcode/api/src/lifecycleKinds.ts";

/*
 * Every lifecycle email (services/api/src/lifecycleEmails.ts) on one layout: the same
 * paper, ink and green as the welcome and receipt emails, a dark headline band, figures in
 * tiles, one button. Each kind is a few lines of copy below, written for the moment it
 * arrives, never a template with blanks.
 */

const FLOOR_VIEWS_PER_DOLLAR = 500; // ECONOMICS: 500 verified views per $1 at the starting bid (lib/site.ts)
const font = "Arial, Helvetica, sans-serif";
const ink = "#25241f", muted = "#56534e", faint = "#8a867b", paper = "#fcfbf7", page = "#f1efea", edge = "#dedbd2", green = "#245b38";
const paragraph = { fontFamily: font, fontSize: "16px", lineHeight: "27px", color: muted, margin: "0 0 16px" };

const money = (micros: number) => {
  const dollars = micros / 1_000_000;
  return Number.isInteger(dollars) || dollars >= 100
    ? `$${Math.round(dollars).toLocaleString("en-US")}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const count = (value: number) => Math.round(value).toLocaleString("en-US");
const day = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const rate = (clicks: number, views: number) => (views > 0 ? `${((clicks / views) * 100).toFixed(clicks / views >= 0.1 ? 0 : 1)}%` : "0%");
const viewsFor = (micros: number) => Math.floor(micros / 1_000_000) * FLOOR_VIEWS_PER_DOLLAR;
const num = (data: Record<string, unknown>, key: string) => (typeof data[key] === "number" ? (data[key] as number) : Number(data[key] ?? 0) || 0);
const text = (data: Record<string, unknown>, key: string) => (typeof data[key] === "string" && (data[key] as string).trim() !== "" ? (data[key] as string).trim() : null);
const planName = (data: Record<string, unknown>) => {
  const plan = text(data, "plan") ?? "paid";
  return `${plan.charAt(0).toUpperCase()}${plan.slice(1)} plan`;
};

interface Tile { label: string; value: string; note?: string }
interface Content {
  subject: string;
  preview: string;
  kicker: string;
  title: string;
  intro: string[];
  tiles?: Tile[];
  list?: { ordered: boolean; items: string[] };
  card?: { brand: string; headline: string };
  offer?: string | null;
  cta: string;
  after?: string[];
}

function offerLine(offer: LifecycleOffer | null): string | null {
  if (offer === null || !offer.live) return null;
  const until = offer.endsAt === null ? "" : `, until ${day(offer.endsAt)}`;
  return `First-deposit match: add ${money(offer.minimumMicros)} or more and we add ${money(offer.bonusMicros)} of credit on top${until}.`;
}

/** The copy for one email. Pure: the same job always reads the same. */
export function lifecycleContent(job: Pick<LifecycleJob, "kind" | "name" | "data" | "offer">): Content {
  const d = job.data;
  const brand = job.name.trim() || "your brand";
  const person = job.name.trim().split(/\s+/)[0] || "there";
  const campaign = text(d, "campaignName") ?? "Your campaign";
  const headline = text(d, "headline");
  const offer = offerLine(job.offer);
  const kicker = LIFECYCLE_KINDS[job.kind].audience === "member" ? "Your ADCode plan" : "Your advertiser account";

  switch (job.kind) {
    case "adv-start-1d":
      return {
        subject: "Your first ADCode card is a few minutes away",
        preview: "Type your website and we fill in the rest. A budget you choose, results as they happen.",
        kicker, title: `${brand}, let's put your card in front of developers.`,
        intro: ["You opened an advertiser account yesterday. A first campaign takes about five minutes: type your website, and we read your name, your logo and a first line from it."],
        card: { brand, headline: "Your one-line pitch to developers" },
        list: { ordered: true, items: [
          "Type your website. Your name, logo and a first message fill themselves in.",
          "Choose who sees it: the languages, frameworks and tools your customers use.",
          `Pick a budget. $10 buys about ${count(viewsFor(10_000_000))} verified views at the starting bid.`,
        ] },
        offer, cta: "Build my first card",
        after: ["You pay only for verified views, you see every view and click as it happens, and you can pause at any time."],
      };
    case "adv-start-4d":
      return {
        subject: "What a small test campaign on ADCode looks like",
        preview: "Advertising isn't about guaranteed customers. It's about being known before someone needs you.",
        kicker, title: "Advertising isn't about guaranteed customers.",
        intro: [
          d["backfill"] === true
            ? `It's about making sure that when a developer needs what you make, they already know you exist. You opened an advertiser account for ${brand} a while ago; here's what a first test looks like now.`
            : "It's about making sure that when a developer needs what you make, they already know you exist. A card in ADCode sits in the editor while people build, and it's there on the day they go looking.",
          "The easiest way to find out whether it works for you is a small test. At the starting bid:",
        ],
        tiles: [
          { label: "$10", value: count(viewsFor(10_000_000)), note: "verified views" },
          { label: "$25", value: count(viewsFor(25_000_000)), note: "verified views" },
          { label: "$50", value: count(viewsFor(50_000_000)), note: "verified views" },
        ],
        offer, cta: "Start a test campaign",
        after: ["Every view, click and dollar appears in your portal as it happens, and you can stop whenever you like."],
      };
    case "adv-start-10d":
      return {
        subject: "Should we keep your advertiser account ready?",
        preview: "One last note from us. If something stopped you, reply and tell us.",
        kicker, title: "One last note from us.",
        intro: [
          `You opened an advertiser account for ${brand} ten days ago, and nothing has launched yet. That's fine, and we'd rather ask than keep emailing.`,
          "If something got in the way, like the price, the setup, or not knowing who sees the cards, reply to this email. A person reads every reply and will help you set it up.",
        ],
        offer, cta: "Launch my first card",
        after: ["This is the last reminder we'll send about it. Your account stays open either way."],
      };
    case "adv-checkout-left": {
      const amount = num(d, "amountMicros");
      return {
        subject: "Your ADCode top-up didn't finish",
        preview: `Your ${money(amount)} top-up is waiting. Nothing was charged.`,
        kicker, title: "Your top-up didn't go through.",
        intro: [
          `You started adding ${money(amount)} of credit but didn't finish checkout, so nothing was charged.`,
          "If the payment page gave you trouble, try again below, or reply and tell us what happened. We can help with cards, billing countries and invoices.",
        ],
        offer, cta: "Finish adding credit",
      };
    }
    case "adv-fund-campaign":
    case "adv-fund-campaign-3d": {
      const budget = num(d, "budgetMicros"), cpm = num(d, "cpmMicros");
      const later = job.kind === "adv-fund-campaign-3d";
      return {
        subject: later ? `Still want to run ${campaign}?` : `${campaign} is built. It just needs credit.`,
        preview: later ? "Your campaign has been waiting three days for credit." : "Add credit and your card starts showing as soon as it's approved.",
        kicker, title: later ? "Your campaign is still waiting." : "Your campaign is ready to run.",
        intro: later
          ? [`${campaign} has been ready for three days. Nothing has been charged, and nothing shows until there's credit on the account.`, "Want to start smaller? Lower the budget first. A short test is the quickest way to learn whether it works for you."]
          : [`${campaign} is set up with a ${money(budget)} budget, but there's no credit on the account yet, so it can't show.`, "Add credit and it goes live as soon as the card is approved. You decide how much to add."],
        ...(budget > 0 ? { tiles: [
          { label: "Budget", value: money(budget) },
          ...(cpm > 0 ? [{ label: "At your bid", value: count((budget / cpm) * 1000), note: "verified views" }] : []),
        ] } : {}),
        offer, cta: "Add credit",
        ...(later ? { after: ["If you've decided against it, there's nothing to do."] } : {}),
      };
    }
    case "adv-weekly-report": {
      const views = num(d, "views"), clicks = num(d, "clicks"), spent = num(d, "spentMicros"), before = num(d, "previousViews");
      const change = before > 0 ? Math.round(((views - before) / before) * 100) : null;
      const top = text(d, "topCampaign");
      return {
        subject: `Your week on ADCode: ${count(views)} views, ${count(clicks)} clicks`,
        preview: `${rate(clicks, views)} click rate, ${money(spent)} spent in the last seven days.`,
        kicker: "Weekly results", title: "Your week in numbers.",
        intro: [top === null ? "Here's what your cards did over the last seven days." : `Here's what your cards did over the last seven days. ${top} did the most work.`],
        tiles: [
          { label: "Views", value: count(views), ...(change === null ? {} : { note: `${change >= 0 ? "+" : ""}${change}% on the week before` }) },
          { label: "Clicks", value: count(clicks) },
          { label: "Click rate", value: rate(clicks, views) },
          { label: "Spent", value: money(spent) },
        ],
        cta: "See the full report",
        after: [num(d, "activeCampaigns") === 0
          ? "Nothing is running right now. Start another campaign to keep showing up while people work."
          : "Want more of the same? Raise the budget on the campaign that's working."],
      };
    }
    case "adv-comeback": {
      const views = num(d, "views"), clicks = num(d, "clicks");
      return {
        subject: "Ready for another round?",
        preview: "Your last campaign finished two weeks ago.",
        kicker, title: "Your last campaign finished two weeks ago.",
        intro: [
          views > 0 ? `${campaign} was seen ${count(views)} times and clicked ${count(clicks)} times before its budget ran out.` : `${campaign} spent its budget two weeks ago.`,
          "A card keeps you in mind for the day someone needs what you make. When it stops showing, so does that.",
        ],
        cta: "Start a new campaign",
      };
    }
    case "adv-payment-failed": {
      const amount = num(d, "amountMicros");
      return {
        subject: "Your ADCode payment didn't go through",
        preview: `Your ${money(amount)} payment failed and nothing was charged.`,
        kicker: "Billing", title: "Your payment didn't go through.",
        intro: [
          `We couldn't take your ${money(amount)} payment, so no credit was added and nothing was charged.`,
          "This usually means the bank declined it, the card details didn't match, or the card doesn't allow online payments. Try again with the same card or a different one.",
        ],
        cta: "Try again",
        after: ["If it keeps failing, reply with the time you tried and we'll look into it."],
      };
    }
    case "adv-payment-review": {
      const amount = num(d, "amountMicros");
      return {
        subject: "We're checking your ADCode payment",
        preview: "Your payment arrived and needs a quick check before the credit is added.",
        kicker: "Billing", title: "Your payment is being checked.",
        intro: [
          `Your ${money(amount)} payment arrived, and it needs a manual check before the credit is added. Checks like this protect you and other advertisers from card fraud.`,
          "You'll get a receipt as soon as the credit is on your account. You don't need to pay again.",
        ],
        cta: "View billing",
      };
    }
    case "adv-payment-reversed": {
      const amount = num(d, "amountMicros"), refunded = num(d, "refundedMicros");
      const partial = d["state"] === "partially_reversed";
      const when = num(d, "orderCreatedAt");
      return {
        subject: partial ? "A payment on your ADCode account was partly refunded" : "A payment on your ADCode account was refunded",
        preview: `Your ${money(amount)} payment was ${partial ? "partly " : ""}refunded.`,
        kicker: "Billing", title: partial ? "A payment was partly refunded." : "A payment was refunded.",
        intro: [
          `Your ${money(amount)} payment${when > 0 ? ` from ${day(when)}` : ""} was ${partial ? "partly " : ""}refunded${refunded > 0 ? `: ${money(refunded)} back to you` : ""}. Your credit balance has been updated to match.`,
          "Refunds usually reach your statement within 5 to 10 business days, depending on your bank.",
        ],
        cta: "View billing",
        after: ["If you didn't ask for this refund, reply and we'll explain."],
      };
    }
    case "adv-payment-disputed": {
      const amount = num(d, "amountMicros");
      return {
        subject: "A payment on your ADCode account is disputed",
        preview: `Your bank opened a dispute on a ${money(amount)} payment.`,
        kicker: "Billing", title: "A payment is disputed.",
        intro: [
          `Your bank has opened a dispute on your ${money(amount)} payment. While it's open, your credit balance may be reduced by that amount, and campaigns relying on it may pause.`,
          "If you didn't mean to dispute it, ask your bank to withdraw it, or reply here and we'll help sort it out.",
        ],
        cta: "View billing",
      };
    }
    case "adv-match-granted": {
      const bonus = num(d, "bonusMicros");
      return {
        subject: `Your ${money(bonus)} match is on your account`,
        preview: `We added ${money(bonus)} of credit to match your first deposit.`,
        kicker: "First-deposit match", title: `${money(bonus)} added. Thanks for your first deposit.`,
        intro: [`We matched your first deposit with ${money(bonus)} of bonus credit. It's already on your balance and spends like any other credit: about ${count(viewsFor(bonus))} more verified views at the starting bid.`],
        tiles: [{ label: "Bonus credit", value: money(bonus) }, { label: "About", value: count(viewsFor(bonus)), note: "more verified views" }],
        cta: "Put it to work",
        after: ["Bonus credit can't be cashed out or refunded. The full terms are on our terms page."],
      };
    }
    case "adv-card-in-review":
      return {
        subject: "We're reviewing your card",
        preview: "New advertisers' first cards get a quick check by a person.",
        kicker: "Campaign", title: "Your card is in review.",
        intro: [
          `Your card for ${campaign} is waiting for review. New advertisers' first cards are checked by a person before they show.`,
          "We'll email you as soon as it's approved, or if anything needs a change.",
        ],
        ...(headline === null ? {} : { card: { brand, headline } }),
        cta: "View campaign",
      };
    case "adv-card-rejected":
      return {
        subject: "One of your ADCode cards needs a change",
        preview: "It didn't pass review. Here are the usual reasons and how to fix them.",
        kicker: "Campaign", title: "Your card needs a change before it can run.",
        intro: [`Your card${headline === null ? "" : ` "${headline}"`} in ${campaign} didn't pass review, so it isn't showing. The usual reasons:`],
        list: { ordered: false, items: [
          "The headline makes a claim the landing page doesn't back up.",
          "The link doesn't load, redirects somewhere else, or isn't https.",
          "The logo is hard to read, or belongs to another company.",
          "The product isn't allowed: gambling, adult content, malware, or anything deceptive.",
        ] },
        cta: "Edit the card",
        after: ["Not sure what to change? Reply to this email and we'll tell you exactly why."],
      };
    case "adv-campaign-live": {
      const budget = num(d, "budgetMicros"), cpm = num(d, "cpmMicros");
      return {
        subject: `${campaign} is live`,
        preview: "Your card is approved and showing to developers now.",
        kicker: "Campaign", title: "You're live.",
        intro: [`Your card in ${campaign} is approved and showing to developers in ADCode now.`],
        card: { brand, headline: headline ?? campaign },
        tiles: [
          { label: "Budget", value: money(budget) },
          ...(cpm > 0 ? [{ label: "Bid", value: money(cpm), note: "per 1,000 views" }, { label: "About", value: count((budget / cpm) * 1000), note: "verified views" }] : []),
        ],
        cta: "Watch it run",
        after: ["Views and clicks appear in your portal as they happen. We'll email you when 80% of the budget is spent, so it never runs out without warning."],
      };
    }
    case "adv-first-views":
      return {
        subject: "Developers are seeing your card",
        preview: "Your first campaign just passed about 100 verified views.",
        kicker: "Campaign", title: "Your first 100 views are in.",
        intro: [
          `${campaign} has passed about 100 verified views: developers who had your card on screen while they worked.`,
          "Early numbers move a lot. Give it a few hundred more views before judging the click rate, and if it stays low, try a sharper headline.",
        ],
        cta: "See your numbers",
      };
    case "adv-budget-low": {
      const budget = num(d, "budgetMicros"), spent = num(d, "spentMicros");
      return {
        subject: `${campaign} has used 80% of its budget`,
        preview: `${money(Math.max(budget - spent, 0))} left. Top up to keep it running.`,
        kicker: "Campaign", title: "Your campaign is nearly through its budget.",
        intro: [
          `${campaign} has spent ${money(spent)} of its ${money(budget)} budget, and it stops showing when the rest is spent.`,
          "To keep it running, add credit and raise the budget. If it's done what you needed, there's nothing to do.",
        ],
        tiles: [{ label: "Spent", value: money(spent) }, { label: "Left", value: money(Math.max(budget - spent, 0)) }],
        cta: "Add credit",
      };
    }
    case "adv-budget-spent": {
      const views = num(d, "views"), clicks = num(d, "clicks"), spent = num(d, "spentMicros"), budget = num(d, "budgetMicros");
      return {
        subject: `${campaign} finished: ${count(views)} views, ${count(clicks)} clicks`,
        preview: `Your ${money(budget)} budget is spent. Here's what it did.`,
        kicker: "Campaign results", title: "Your campaign has finished its budget.",
        intro: [`${campaign} has spent its ${money(budget)} budget and stopped showing. Here's what it did:`],
        tiles: [
          { label: "Views", value: count(views) },
          { label: "Clicks", value: count(clicks) },
          { label: "Click rate", value: rate(clicks, views) },
          { label: "Spent", value: money(spent) },
        ],
        cta: "Run it again",
        after: [
          ...(clicks > 0 ? [`That's ${money(Math.round(spent / clicks))} per click.`] : []),
          "To run it again, raise the budget on the campaign. Your card, targeting and bid stay exactly as they are.",
        ],
      };
    }
    case "adv-suspended":
      return {
        subject: "Your ADCode advertiser account is paused",
        preview: "Your cards aren't showing. Reply and we'll tell you what we need.",
        kicker, title: "Your advertiser account is paused.",
        intro: [
          "We've paused your advertiser account, so your cards aren't showing.",
          "This happens when something needs a closer look, such as a payment or a card that may not meet our ad policy. Reply to this email and we'll tell you what we need to restore it.",
        ],
        cta: "Open your portal",
      };
    case "plan-payment-failed":
      return {
        subject: "Your ADCode plan renewal didn't go through",
        preview: "Update your payment method to keep your plan.",
        kicker, title: "We couldn't renew your plan.",
        intro: [
          `Hi ${person}, the payment for your ${planName(d)} didn't go through, so the plan is on hold. Your projects and settings are safe.`,
          "Update your card or try another payment method to pick up where you left off. ADCode's free models stay available in the meantime.",
        ],
        cta: "Update payment",
      };
    case "plan-ending": {
      const ends = num(d, "endsAt");
      return {
        subject: `Your ADCode ${planName(d)} ends on ${day(ends)}`,
        preview: "You won't be charged again. Everything stays on until then.",
        kicker, title: "Your plan is set to end.",
        intro: [
          `Hi ${person}, you cancelled your ${planName(d)}. It stays active until ${day(ends)}, and you won't be charged again.`,
          "Changed your mind? You can restart it from your account at any time.",
        ],
        cta: "Manage your plan",
      };
    }
    case "plan-ended": {
      const ends = num(d, "endsAt");
      return {
        subject: "Your ADCode plan has ended",
        preview: "The free models are still yours. Restart a plan whenever you like.",
        kicker, title: "Your plan has ended.",
        intro: [
          `Hi ${person}, your ${planName(d)} ended on ${day(ends)}. ADCode's free models are still yours to use.`,
          "If you want the paid models and the higher daily allowance back, restarting a plan takes a minute.",
        ],
        cta: "See plans",
      };
    }
    case "plan-checkout-left":
      return {
        subject: `Finish upgrading to the ${planName(d)}`,
        preview: "Your checkout didn't finish. Nothing was charged.",
        kicker, title: "Your upgrade didn't finish.",
        intro: [
          `Hi ${person}, you started checking out the ${planName(d)} but didn't finish, so nothing was charged.`,
          "If the payment page gave you trouble, reply and tell us what happened.",
        ],
        cta: "Finish upgrading",
      };
  }
}

function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <Row style={{ margin: "4px 0 20px" }}>
      {tiles.map((tile) => (
        <Column key={tile.label} style={{ padding: "0 4px", verticalAlign: "top", width: `${Math.floor(100 / tiles.length)}%` }}>
          <Section style={{ backgroundColor: page, border: `1px solid ${edge}`, borderRadius: "12px", padding: "14px 12px" }}>
            <Text style={{ fontFamily: font, fontSize: "12px", lineHeight: "16px", color: faint, margin: "0 0 6px" }}>{tile.label}</Text>
            <Text style={{ fontFamily: font, fontSize: "22px", lineHeight: "26px", fontWeight: 700, color: ink, margin: "0" }}>{tile.value}</Text>
            {tile.note !== undefined && <Text style={{ fontFamily: font, fontSize: "12px", lineHeight: "16px", color: faint, margin: "6px 0 0" }}>{tile.note}</Text>}
          </Section>
        </Column>
      ))}
    </Row>
  );
}

/** How the card looks in the editor, drawn in tables so it survives every mail client. */
function CardPreview({ brand, headline }: { brand: string; headline: string }) {
  return (
    <Section style={{ margin: "4px 0 22px", backgroundColor: "#1c1b18", borderRadius: "12px", padding: "16px" }}>
      <Row>
        <Column style={{ width: "44px", verticalAlign: "top" }}>
          <Text style={{ margin: "0", width: "36px", height: "36px", lineHeight: "36px", borderRadius: "9px", backgroundColor: "#e9e4d6", color: ink, fontFamily: font, fontWeight: 700, fontSize: "16px", textAlign: "center" }}>
            {brand.trim().charAt(0).toUpperCase() || "A"}
          </Text>
        </Column>
        <Column style={{ verticalAlign: "top" }}>
          <Text style={{ margin: "0 0 2px", fontFamily: font, fontSize: "13px", lineHeight: "18px", color: "#cec7b5" }}>{brand} <span style={{ color: "#8f8a7c" }}>· Sponsored</span></Text>
          <Text style={{ margin: "0", fontFamily: font, fontSize: "15px", lineHeight: "21px", fontWeight: 600, color: "#f5f1e7" }}>{headline}</Text>
        </Column>
      </Row>
    </Section>
  );
}

export function LifecycleEmail({ content, actionUrl, unsubscribeUrl, postalAddress, siteOrigin, reason }: {
  content: Content; actionUrl: string; unsubscribeUrl: string | null; postalAddress: string; siteOrigin: string; reason: string;
}) {
  return (
    <Html lang="en">
      <Head />
      <Body style={{ backgroundColor: page, margin: "0", padding: "0", fontFamily: font }}>
        <Preview>{content.preview}</Preview>
        <Container style={{ maxWidth: "580px", width: "100%", margin: "0 auto" }}>
          <Section style={{ padding: "32px 24px 20px" }}>
            <Link href={siteOrigin} style={{ color: ink, fontSize: "20px", fontWeight: 700, textDecoration: "none" }}>adcode.</Link>
          </Section>
          <Section style={{ backgroundColor: paper, border: `1px solid ${edge}`, borderRadius: "16px" }}>
            <Section style={{ backgroundColor: "#24231f", padding: "30px 28px", borderRadius: "16px 16px 0 0" }}>
              <Text style={{ color: "#cec7b5", fontSize: "12px", lineHeight: "16px", margin: "0 0 12px" }}>{content.kicker}</Text>
              <Heading as="h1" style={{ color: "#f5f1e7", fontSize: "28px", lineHeight: "35px", fontWeight: 600, margin: "0" }}>{content.title}</Heading>
            </Section>
            <Section style={{ padding: "28px 24px 8px" }}>
              {content.intro.map((line) => <Text key={line} style={paragraph}>{line}</Text>)}
              {content.card !== undefined && <CardPreview {...content.card} />}
              {content.tiles !== undefined && content.tiles.length > 0 && <Tiles tiles={content.tiles} />}
              {content.list !== undefined && (
                <Section style={{ margin: "0 0 18px" }}>
                  {content.list.items.map((item, index) => (
                    <Text key={item} style={{ ...paragraph, margin: "0 0 10px", paddingLeft: "28px", position: "relative" }}>
                      <span style={{ display: "inline-block", width: "22px", marginLeft: "-28px", marginRight: "6px", color: green, fontWeight: 700 }}>{content.list!.ordered ? `${index + 1}.` : "•"}</span>{item}
                    </Text>
                  ))}
                </Section>
              )}
              {content.offer != null && (
                <Section style={{ margin: "0 0 20px", border: `1px solid ${green}`, borderRadius: "12px", backgroundColor: "#edf3ee", padding: "12px 16px" }}>
                  <Text style={{ fontFamily: font, fontSize: "15px", lineHeight: "23px", color: green, fontWeight: 600, margin: "0" }}>{content.offer}</Text>
                </Section>
              )}
              <Button href={actionUrl} style={{ backgroundColor: green, borderRadius: "8px", color: "#ffffff", fontSize: "15px", fontWeight: 600, lineHeight: "22px", padding: "14px 24px", textDecoration: "none", boxSizing: "border-box", textAlign: "center" }}>
                {content.cta} →
              </Button>
              <Section style={{ height: "20px" }} />
              {(content.after ?? []).map((line) => <Text key={line} style={{ ...paragraph, fontSize: "14px", lineHeight: "23px" }}>{line}</Text>)}
            </Section>
          </Section>
          <Section style={{ padding: "24px 24px 36px" }}>
            <Hr style={{ borderColor: "#d9d5cb", margin: "0 0 14px" }} />
            <Text style={{ ...paragraph, fontSize: "12px", lineHeight: "20px", margin: "0 0 8px" }}>
              {reason}{unsubscribeUrl !== null && <> <Link href={unsubscribeUrl} style={{ color: "#4c493e" }}>Unsubscribe from these</Link>.</>}
            </Text>
            <Text style={{ ...paragraph, fontSize: "12px", lineHeight: "20px", margin: "0 0 8px" }}>ADCode by Bluethenics<br />{postalAddress}</Text>
            <Link href="mailto:adcode@bluethenics.com" style={{ color: "#4c493e", fontSize: "12px", lineHeight: "24px" }}>Contact support</Link>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

function reasonFor(kind: LifecycleKind): string {
  const info = LIFECYCLE_KINDS[kind];
  if (info.category === "account") return "This is a service email about your ADCode account. It isn't marketing and doesn't subscribe you to anything.";
  return info.audience === "advertiser"
    ? "You're getting this because you have an ADCode advertiser account. Receipts and payment notices are sent either way."
    : "You're getting this because you started a plan checkout on ADCode.";
}

export async function renderLifecycle(input: LifecycleRenderInput) {
  const content = lifecycleContent(input.job);
  const email = (
    <LifecycleEmail content={content} actionUrl={input.actionUrl} unsubscribeUrl={input.unsubscribeUrl}
      postalAddress={input.postalAddress} siteOrigin={input.siteOrigin} reason={reasonFor(input.job.kind)} />
  );
  const [html, plain] = await Promise.all([render(email), render(email, { plainText: true })]);
  return { subject: content.subject, html, text: plain };
}

/** Invented example data for each kind: the admin's test send and the tests. */
export const LIFECYCLE_SAMPLES: Record<LifecycleKind, Pick<LifecycleJob, "name" | "data" | "offer">> = (() => {
  const offer: LifecycleOffer = { live: true, minimumMicros: 50_000_000, bonusMicros: 50_000_000, endsAt: null };
  const campaign = { campaignId: "cmp_example", campaignName: "Tracewell launch", headline: "Find the line that broke prod, in under a minute" };
  const adv = (data: Record<string, unknown> = {}, withOffer = false) => ({ name: "Tracewell", data, offer: withOffer ? offer : null });
  const member = (data: Record<string, unknown>) => ({ name: "Sam Rivera", data, offer: null });
  return {
    "adv-start-1d": adv({}, true),
    "adv-start-4d": adv({}, true),
    "adv-start-10d": adv({}, true),
    "adv-checkout-left": adv({ orderId: "ord_example", amountMicros: 50_000_000 }, true),
    "adv-fund-campaign": adv({ ...campaign, budgetMicros: 50_000_000, cpmMicros: 2_000_000 }, true),
    "adv-fund-campaign-3d": adv({ ...campaign, budgetMicros: 50_000_000, cpmMicros: 2_000_000 }, true),
    "adv-weekly-report": adv({ views: 18_420, clicks: 212, spentMicros: 36_840_000, previousViews: 15_100, previousClicks: 160, topCampaign: campaign.campaignName, activeCampaigns: 1 }),
    "adv-comeback": adv({ ...campaign, views: 24_910, clicks: 287 }),
    "adv-payment-failed": adv({ orderId: "ord_example", amountMicros: 50_000_000 }),
    "adv-payment-review": adv({ orderId: "ord_example", amountMicros: 250_000_000 }),
    "adv-payment-reversed": adv({ orderId: "ord_example", amountMicros: 100_000_000, refundedMicros: 40_000_000, state: "partially_reversed", orderCreatedAt: Date.UTC(2026, 10, 20) }),
    "adv-payment-disputed": adv({ orderId: "ord_example", amountMicros: 100_000_000 }),
    "adv-match-granted": adv({ bonusMicros: 50_000_000 }),
    "adv-card-in-review": adv(campaign),
    "adv-card-rejected": adv(campaign),
    "adv-campaign-live": adv({ ...campaign, budgetMicros: 100_000_000, cpmMicros: 2_000_000 }),
    "adv-first-views": adv({ ...campaign, spentMicros: 200_000, cpmMicros: 2_000_000 }),
    "adv-budget-low": adv({ ...campaign, budgetMicros: 100_000_000, spentMicros: 82_400_000 }),
    "adv-budget-spent": adv({ ...campaign, budgetMicros: 100_000_000, spentMicros: 99_100_000, views: 49_550, clicks: 611 }),
    "adv-suspended": adv(),
    "plan-payment-failed": member({ plan: "pro", periodEnd: Date.UTC(2026, 11, 14) }),
    "plan-ending": member({ plan: "pro", endsAt: Date.UTC(2026, 11, 31) }),
    "plan-ended": member({ plan: "pro", endsAt: Date.UTC(2026, 11, 1) }),
    "plan-checkout-left": member({ plan: "max" }),
  };
})();

/** One kind with its example data, as the admin's test send and the tests see it. */
export async function renderLifecycleSample(kind: LifecycleKind, siteOrigin: string, postalAddress: string) {
  const origin = new URL(siteOrigin);
  const sample = LIFECYCLE_SAMPLES[kind];
  const job: LifecycleJob = { id: "sample", leaseToken: "sample", kind, email: "sample@example.com", unsubscribeToken: null, ...sample };
  return renderLifecycle({
    job, actionUrl: lifecycleActionUrl(origin, kind, sample.data),
    unsubscribeUrl: LIFECYCLE_KINDS[kind].category === "updates" ? lifecycleUnsubscribeUrl(origin, "00000000-0000-4000-8000-000000000000") : null,
    postalAddress, siteOrigin: origin.origin,
  });
}
