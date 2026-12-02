/**
 * What the `/advertisers` page says, kept apart from its markup so the numbers it quotes
 * come from the same constants the marketplace bills by.
 *
 * Every figure here is either derived from `ECONOMICS` or read live from `/v1/stats`. The
 * page never states a reach number of its own: advertisers buy on numbers, and one typed
 * into a file goes stale the day it ships. `/v1/impressions` is deliberately not used -
 * it is a composite activity score, not billable ad views, and quoting it to somebody
 * buying ad views would overstate what they get.
 */
import { ECONOMICS, blockMicrosToCpmMicros } from "./site";
import { meetsPublicStatsThreshold, parsePublicStats, type PublicStats } from "./publicStats";
import { readApi } from "./apiRead";

/** Whole dollars from micros, with cents only when there are any. */
export function dollars(micros: bigint): string {
  const cents = Number(micros / 10_000n);
  return cents % 100 === 0 ? `$${(cents / 100).toLocaleString("en-US")}` : `$${(cents / 100).toFixed(2)}`;
}

/** The floor price of one 500-view block, and the CPM it works out to. */
export const FLOOR = {
  block: dollars(ECONOMICS.floorBlockMicros),
  cpm: dollars(blockMicrosToCpmMicros(ECONOMICS.floorBlockMicros)),
  views: Number(ECONOMICS.impressionsPerBlock),
} as const;

/** Budgets an advertiser might start with, and the verified views each buys at the floor. */
export function budgetExamples(budgets: readonly number[] = [25, 100, 500]): { budget: string; views: number }[] {
  return budgets.map((budget) => {
    const blocks = (BigInt(budget) * 1_000_000n) / ECONOMICS.floorBlockMicros;
    return { budget: `$${budget.toLocaleString("en-US")}`, views: Number(blocks * ECONOMICS.impressionsPerBlock) };
  });
}

/**
 * The live network figures, or null when they are unavailable or still too small to be
 * worth showing - the same gate the homepage counter uses, so the two never disagree.
 */
export function publishable(stats: PublicStats | null): PublicStats | null {
  return stats !== null && meetsPublicStatsThreshold(stats) ? stats : null;
}

/** Server-side first paint of the live figures; the client refreshes them every minute. */
export async function readNetworkStats(): Promise<PublicStats | null> {
  try {
    const response = await readApi("/v1/stats", 60);
    return response.ok ? publishable(parsePublicStats(await response.json())) : null;
  } catch {
    return null;
  }
}

/**
 * The developer contexts a campaign can target, as the campaign builder groups them, with
 * the tag each one sends (`TagPicker`'s vocabulary), so a pick on the advertiser page is a
 * pick the builder already understands.
 */
export const TARGET_GROUPS: readonly { group: string; tags: readonly (readonly [id: string, label: string])[] }[] = [
  { group: "Languages", tags: [["lang:typescript", "TypeScript"], ["lang:javascript", "JavaScript"], ["lang:python", "Python"], ["lang:rust", "Rust"], ["lang:go", "Go"], ["lang:java", "Java"], ["lang:csharp", "C#"], ["lang:cpp", "C++"], ["lang:kotlin", "Kotlin"], ["lang:swift", "Swift"], ["lang:php", "PHP"], ["lang:ruby", "Ruby"], ["lang:sql", "SQL"], ["lang:shell", "Shell"], ["lang:lua", "Lua"], ["lang:c", "C"]] },
  { group: "Frameworks", tags: [["fw:react", "React"], ["fw:next", "Next.js"], ["fw:vue", "Vue"], ["fw:nuxt", "Nuxt"], ["fw:svelte", "Svelte"], ["fw:angular", "Angular"], ["fw:django", "Django"], ["fw:rails", "Rails"], ["fw:laravel", "Laravel"], ["fw:express", "Express"], ["fw:spring", "Spring"]] },
  { group: "Tools", tags: [["tool:docker", "Docker"], ["tool:kubernetes", "Kubernetes"], ["tool:terraform", "Terraform"], ["tool:npm", "npm"], ["tool:vite", "Vite"], ["tool:webpack", "Webpack"], ["tool:cargo", "Cargo"], ["tool:gradle", "Gradle"], ["tool:maven", "Maven"]] },
  { group: "Platforms", tags: [["platform:web", "Web"], ["platform:backend", "Backend"], ["platform:mobile", "Mobile"], ["platform:desktop", "Desktop"]] },
];

/** The same groups by display name, for places that only list them. */
export const TARGETING: readonly { group: string; tags: readonly string[] }[] = TARGET_GROUPS.map((group) => ({ group: group.group, tags: group.tags.map(([, label]) => label) }));

/**
 * What other developer ad networks publish about getting started, quoted from their own
 * pages. Dated, sourced and linked on the page: a competitor's price is a claim about
 * somebody else, and it is only fair while it is still what they say.
 */
export const MARKET_CHECKED = "2 December 2026";
export const MARKET: readonly { name: string; minimum: number | null; minimumText: string; cpm: string; selfServe: boolean; source: string }[] = [
  { name: "EthicalAds", minimum: 1000, minimumText: "$1,000", cpm: "$3.10 to $5.25 CPM", selfServe: true, source: "https://www.ethicalads.io/advertisers/pricing/" },
  { name: "daily.dev Ads", minimum: null, minimumText: "Not published, sales-led", cpm: "Not published", selfServe: false, source: "https://business.daily.dev/pricing/" },
  { name: "Carbon Ads", minimum: null, minimumText: "Quoted, sales-led", cpm: "Quoted per campaign", selfServe: false, source: "https://www.carbonads.net/media-kit" },
];

export const ADVERTISER_FAQ: readonly { q: string; a: string }[] = [
  {
    q: "What exactly am I paying for?",
    a: `Verified views, sold in blocks of ${FLOOR.views}. A view counts only after your card has been on screen for at least four seconds while the editor window is focused, and the receipt has synced to our servers. Fetches, hidden windows and expired cards never bill.`,
  },
  {
    q: "How much does it cost?",
    a: `Bids start at ${FLOOR.block} per ${FLOOR.views} verified views, which is a ${FLOOR.cpm} CPM. Each slot runs a second-price auction, so when you win you pay just enough to beat the next bid, never more than your maximum.`,
  },
  {
    q: "Who will see my ad?",
    a: "Developers writing code in ADCode, on the desktop app and in the browser. Target everyone, or pick from 45 contexts (languages, frameworks, tools and platforms) and your card serves only to developers working in them.",
  },
  {
    q: "Can I target specific countries or regions?",
    a: "Yes. Choose worldwide, or pick countries one by one or by region (North America, the European Union, India and South Asia and more). The country comes from the connection at our edge for that one ad request and is never stored. Region and stack targeting combine: a campaign for Rust in Germany serves only to Rust developers in Germany.",
  },
  {
    q: "Does targeting read anyone's code?",
    a: "No. The editor matches a small, fixed vocabulary of tags (such as lang:rust or fw:next) on the device. No source code, file names or personal data reach the ad server, so there is nothing about a developer to sell.",
  },
  {
    q: "How fast can a campaign go live?",
    a: "Minutes. Four short steps take your audience, your ad and your budget, then show you the ad in place before you launch. Cards pass automated checks (https links, image-only logos, length limits) on submit, so a funded campaign starts serving right away. You can pause it at any time.",
  },
  {
    q: "Is there a minimum spend or a contract?",
    a: `No contract. The smallest campaign is one block at ${FLOOR.block}. Credits you do not spend stay in your balance for the next campaign.`,
  },
  {
    q: "Can I see my ad before I pay anything?",
    a: "Yes. Build the whole campaign without an account: audience, card and budget. The last step shows your card exactly as the desktop app and the browser editor draw it, with the views your budget buys. You sign in and pay only to launch it.",
  },
  {
    q: "How do I measure what it brings in?",
    a: "Every card links to the https address you enter, exactly as you enter it, so UTM parameters reach your own analytics. Your workspace shows views, clicks and spend for each campaign, day by day, and up to three versions of a card share the budget so you can see which message gets clicked.",
  },
  {
    q: "What if a campaign does not work for me?",
    a: "Pause it, change the card, or stop. A campaign never spends past its budget, and credits you do not spend stay in your balance for the next one. If we ever remove a creative, the unspent budget is refunded.",
  },
  {
    q: "Do I have to talk to sales?",
    a: "No. Everything is self-serve, from the first $1 to a large budget. If you would rather plan a bigger launch with a person, book a call with the founder from this page.",
  },
  {
    q: "Why would developers welcome an ad?",
    a: "Because they are paid for it. Half of every verified view's revenue is credited to the developer who saw it. Ads are what keep the editor and its AI free, and developers can see that in their own earnings.",
  },
];
