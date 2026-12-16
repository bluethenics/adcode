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
import { meetsPublicStatsThreshold, type PublicStats } from "./publicStats";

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


/**
 * The project categories a campaign can target, as the campaign builder groups them, with
 * the tag each one sends (`TagPicker`'s vocabulary), so a pick on the advertiser page is a
 * pick the builder already understands.
 */
export const TARGET_GROUPS: readonly { group: string; tags: readonly (readonly [id: string, label: string])[] }[] = [
  { group: "Project types", tags: [["platform:web", "Web apps"], ["platform:mobile", "Mobile apps"], ["platform:desktop", "Desktop apps"], ["platform:backend", "Backends"]] },
  { group: "Languages", tags: [["lang:typescript", "TypeScript"], ["lang:javascript", "JavaScript"], ["lang:python", "Python"], ["lang:rust", "Rust"], ["lang:go", "Go"], ["lang:java", "Java"], ["lang:csharp", "C#"], ["lang:cpp", "C++"], ["lang:kotlin", "Kotlin"], ["lang:swift", "Swift"], ["lang:php", "PHP"], ["lang:ruby", "Ruby"], ["lang:sql", "SQL"], ["lang:shell", "Shell"], ["lang:lua", "Lua"], ["lang:c", "C"]] },
  { group: "Frameworks", tags: [["fw:react", "React"], ["fw:next", "Next.js"], ["fw:vue", "Vue"], ["fw:nuxt", "Nuxt"], ["fw:svelte", "Svelte"], ["fw:angular", "Angular"], ["fw:django", "Django"], ["fw:rails", "Rails"], ["fw:laravel", "Laravel"], ["fw:express", "Express"], ["fw:spring", "Spring"]] },
  { group: "Tools", tags: [["tool:docker", "Docker"], ["tool:kubernetes", "Kubernetes"], ["tool:terraform", "Terraform"], ["tool:npm", "npm"], ["tool:vite", "Vite"], ["tool:webpack", "Webpack"], ["tool:cargo", "Cargo"], ["tool:gradle", "Gradle"], ["tool:maven", "Maven"]] },
];

const projectLabels = new Map(TARGET_GROUPS.flatMap(({ tags }) => tags));
export const projectLabel = (tag: string) => projectLabels.get(tag) ?? tag;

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
    a: `Verified views, sold in blocks of ${FLOOR.views}. For a view, ADCode checks that the card stayed on screen for at least four seconds in a focused window. An earlier click can also qualify. The server verifies the receipt before billing. Fetching a card alone costs nothing.`,
  },
  {
    q: "How much does it cost?",
    a: `A flat rate of ${FLOOR.block} per ${FLOOR.views} verified views (${FLOOR.cpm} CPM). There is no bidding or auction — every active advertiser gets equal priority and rotates across matching developers.`,
  },
  {
    q: "Who will see my ad?",
    a: "People building projects with ADCode on desktop and in the browser. In the 3.1 desktop app, sponsored cards appear in the corner of chat. For a project campaign, choose one or more project types, languages, frameworks or tools. A project must match at least one of your choices. Leave these options empty for a general campaign.",
  },
  {
    q: "Can I target specific countries or regions?",
    a: "Yes. Choose worldwide, or pick countries one by one or by region (North America, the European Union, India and South Asia and more). ADCode uses the country reported for that request. For example, if you choose Web and Mobile and limit delivery to Germany, a web or mobile project can qualify only when the request comes from Germany.",
  },
  {
    q: "Does targeting read anyone's code?",
    a: "In ADCode 3.1 for desktop, the app identifies broad tags from the current local project’s setup. Direct targeting never sends project names, paths, filenames, code or chat text to ADCode or advertisers. Developers can switch off project matching and still receive general cards.",
  },
  {
    q: "How fast can a campaign go live?",
    a: "Choose an audience, enter the card and destination, set a budget and review the campaign. Delivery depends on validation, funding and available matching views. You can pause the campaign in your workspace.",
  },
  {
    q: "Is there a minimum spend or a contract?",
    a: `No contract. The smallest campaign is one block at ${FLOOR.block}. Credits you do not spend stay in your balance for the next campaign.`,
  },
  {
    q: "Can I see my ad before I pay anything?",
    a: "Yes. Edit the example brand and headline, preview the sponsored card and adjust the budget. Review the draft before continuing to the campaign builder, where you choose the destination and audience.",
  },
  {
    q: "How do I measure what it brings in?",
    a: "The card opens your HTTPS link with your UTM parameters. Conversion tracking can add a click ID. Your workspace shows views, clicks and spend for each campaign, day by day, and up to three versions of a card share the budget so you can see which message gets clicked.",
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
    a: "Developers can earn half the revenue from eligible verified views. They can check their balance in ADCode, choose how often cards appear or switch cards off.",
  },
];
