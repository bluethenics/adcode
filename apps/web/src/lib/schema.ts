/**
 * JSON-LD, in one place.
 *
 * Structured data is what lets a search engine answer a question with this site instead
 * of linking to it, and what lets an answer engine quote it without guessing. Both need
 * the facts stated as data rather than inferred from prose, which is why the economics
 * here come from `site.ts` rather than being typed twice.
 */
import {
  APP_VERSION,
  GITHUB_REPO,
  PARENT,
  SAME_AS,
  SITE,
  SOURCE,
  TEAM,
  WEB_VERSION_URL,
  url,
  formatMicros,
  ECONOMICS,
} from "./site";
import { PAYG_SUMMARY, PLANS_ON_SALE, creditAmount } from "./pricing";
import { WALLET_TOPUPS_CENTS } from "@adcode/api/src/modelWallet.ts";
import type { PaidPack } from "@adcode/api/src/paidTokens.ts";

type Node = Record<string, unknown>;

export function organisation(): Node {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": url("/#organization"),
    name: SITE.name,
    /*
     * The spellings a person actually types.
     *
     * "ADCode" is one word to us and two to nearly everybody else, and it collides head-on
     * with "ad code" in the advertising sense - which is a far older, far better-linked
     * meaning of those characters. `alternateName` is how an entity says "these all denote
     * me" rather than leaving a search engine to decide the query meant the other thing.
     */
    alternateName: ["AdCode", "Ad Code Editor", "ADCode IDE", "ADCode Editor"],
    url: url("/"),
    description: SITE.description,
    slogan: SITE.tagline,
    /*
     * A logo and the profiles that corroborate it.
     *
     * These are the properties a knowledge panel is assembled from: without a logo there
     * is no mark to show beside the name, and without `sameAs` there is nothing
     * independent tying this name to the thing it claims to be. Everything cited is public
     * and checkable - see `SAME_AS` for why nothing aspirational belongs in it.
     */
    logo: url("/icon.svg"),
    founder: { "@type": "Person", name: TEAM.founder, image: url(TEAM.portrait) },
    sameAs: [...SAME_AS],
    /*
     * The edge that makes a subdomain legible.
     *
     * `bluethenics.com` emits the matching `subOrganization` pointing back at this `@id`.
     * A crawler that fetches both sees the same relationship asserted from both ends,
     * which is the difference between a knowledge-graph edge and a hyperlink.
     */
    parentOrganization: {
      "@type": "Organization",
      "@id": PARENT.id,
      name: PARENT.name,
      url: PARENT.url,
    },
  };
}

/**
 * The site as an entity, distinct from the organisation that publishes it.
 *
 * What this buys is the site name in a result - Google reads `WebSite.name` to label the
 * breadcrumb line rather than guessing from the domain, which matters more than usual
 * while the domain is a shared `.workers.dev` subdomain that says nothing about the brand.
 *
 * The `potentialAction` is now honest and so it is declared. A SearchAction has to point at
 * a URL that really performs a search, and `/docs?q=` does: the docs index reads the
 * parameter on the server and hands it to the search field as its initial query, so the
 * URL a crawler constructs from this template returns filtered results without JavaScript
 * having to run first. That is the whole test Google applies before it will show a
 * sitelinks searchbox, and it is why this was absent until the search existed.
 */
export function webSite(): Node {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": url("/#website"),
    name: SITE.name,
    alternateName: ["AdCode", "ADCode Editor"],
    url: url("/"),
    description: SITE.description,
    inLanguage: "en",
    publisher: { "@id": url("/#organization") },
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${url("/docs")}?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function softwareApplication(): Node {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": url("/#app"),
    name: SITE.name,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Windows, macOS, Linux",
    description: SITE.description,
    // Free to the developer is the entire proposition, so it is stated as data.
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    /*
     * The properties that make this an application rather than a page about one.
     *
     * A version and a download URL are what let a result carry "1.0.0" and a direct
     * install route; `softwareRequirements` answers the question every download page is
     * really asked. There is deliberately no `aggregateRating`: there is no review corpus
     * to average, and inventing one is how a software page earns a manual action.
     */
    softwareVersion: APP_VERSION,
    downloadUrl: url("/versions"),
    installUrl: url("/versions"),
    license: SOURCE.licenceUrl,
    releaseNotes: url("/versions#releases"),
    screenshot: url("/images/adcode3/editor-lsp.png"),
    image: [
      url("/opengraph-image.png"),
      url("/images/adcode3/editor-lsp.png"),
      url("/images/adcode3/git-blame.png"),
      url("/images/adcode3/free-models-cards.png"),
    ],
    softwareRequirements: "64-bit Windows 10 or 11, a Mac with Apple silicon or an Intel chip, or an x86-64 Linux desktop with glibc 2.34 or later.",
    publisher: { "@id": url("/#organization") },
    isAccessibleForFree: true,
    featureList: [
      "AI agents that edit across files, run tests, and keep going until done",
      "Parallel threads in separate Git worktrees",
      "Review file changes and test results in a thread",
      "File editor with language server diagnostics and formatting",
      "Multiple integrated terminals",
      "Git: stage, commit, branches, blame, commit browser",
      "Workspace search and replace",
      "Included partner AI with credits, or your own provider key or local model",
      "Import projects and saved ADCode 2.9 conversations",
      "Built-in preview server",
      "Team on GitHub and remote access over Wi-Fi",
    ],
  };
}

/** The browser application has its own URL and requirements, separate from desktop installers. */
export function webApplication(): Node {
  const origin = new URL("/", WEB_VERSION_URL).toString();
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "@id": new URL("/#app", origin).toString(),
    name: "ADCode Web",
    url: origin,
    applicationCategory: "DeveloperApplication",
    browserRequirements: "Requires JavaScript and a modern web browser.",
    description: "Build with ADCode's AI agents in a private cloud workspace in your browser, with included AI credits and no download required.",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@id": url("/#organization") },
    subjectOf: { "@type": "WebPage", "@id": url("/online-ai-code-editor") },
  };
}

/**
 * What the pricing page sells, as offers on the same application node (`/#app`) the layout
 * already declares free. Plans carry their billing unit, so "$9" is never read as one-off.
 */
export function pricingOffers(packs: readonly PaidPack[]): Node {
  const dollars = (cents: number): string => (cents / 100).toFixed(2);
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": url("/#app"),
    name: SITE.name,
    applicationCategory: "DeveloperApplication",
    operatingSystem: "Windows, macOS, Linux",
    offers: [
      { "@type": "Offer", name: "Free editor", price: "0", priceCurrency: "USD", url: url("/versions"),
        description: "The free editor and Tagflow AI, free for every signed-in account." },
      ...PLANS_ON_SALE.map((plan) => ({
        "@type": "Offer", name: `ADCode ${plan.name}`, price: dollars(plan.priceCents), priceCurrency: "USD", url: url("/pricing"),
        description: `${creditAmount(plan.weeklyTokens)} AI credits every day on every hosted model, billed monthly; cancel any time.`,
      })),
      ...WALLET_TOPUPS_CENTS.map((cents) => ({
        "@type": "Offer", name: `$${cents / 100} of AI credits`, price: dollars(cents), priceCurrency: "USD", url: url("/ai-tokens#wallet"),
        description: "USD credits for any paid model in ADCode at the price listed for it. One-time; never expire.",
      })),
    ],
  };
}

export function breadcrumbs(trail: readonly { name: string; path: string }[]): Node {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((step, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: step.name,
      item: url(step.path),
    })),
  };
}

export function faqPage(items: readonly { q: string; a: string }[]): Node {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

export function blogPosting(post: {
  title: string;
  description: string;
  slug: string;
  published: string;
  updated?: string;
}): Node {
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    description: post.description,
    datePublished: post.published,
    dateModified: post.updated ?? post.published,
    mainEntityOfPage: { "@type": "WebPage", "@id": url(`/blog/${post.slug}`) },
    publisher: { "@id": url("/#organization") },
    author: { "@id": url("/#organization") },
  };
}

/**
 * A documentation page, as data.
 *
 * `TechArticle` rather than `BlogPosting`: the distinction is exactly the one the site
 * makes between the two surfaces, and a search engine that knows a page is reference
 * material rather than an essay can answer "how do I turn off format on save" with it.
 */
export function techArticle(page: {
  title: string;
  description: string;
  slug: string;
  section: string;
  published?: string;
  updated?: string;
  images?: readonly string[];
  wordCount?: number;
  readingMinutes?: number;
}): Node {
  const images =
    page.images !== undefined && page.images.length > 0 ? [...page.images] : [url("/opengraph-image.png")];

  return {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: page.title,
    description: page.description,
    articleSection: page.section,
    // Google's Article guidance asks for an image; page screenshots come first when present.
    image: images,
    ...(page.wordCount === undefined ? {} : { wordCount: page.wordCount }),
    ...(page.readingMinutes === undefined ? {} : { timeRequired: `PT${page.readingMinutes}M` }),
    ...(page.published === undefined ? {} : { datePublished: page.published }),
    ...(page.updated === undefined ? {} : { dateModified: page.updated }),
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: [".dx-doc-head h1", ".dx-lede"],
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": url(`/docs/${page.slug}`) },
    publisher: { "@id": url("/#organization") },
    author: { "@id": url("/#organization") },
    about: { "@id": url("/#app") },
    isPartOf: {
      "@type": "WebSite",
      "@id": url("/#website"),
      name: `${SITE.name} documentation`,
      url: url("/docs"),
    },
    inLanguage: SITE.locale,
  };
}

export function docsCollection(
  sections: readonly {
    pages: readonly { slug: string; title: string; description: string }[];
  }[],
): Node {
  const flat = sections.flatMap((section) => section.pages);
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": url("/docs#collection"),
    url: url("/docs"),
    name: `${SITE.name} documentation`,
    description:
      "Guides to installing and updating ADCode 3.1, running coding agents, reviewing Git changes, using AI credits and tracking earnings.",
    isPartOf: { "@id": url("/#website") },
    about: { "@id": url("/#app") },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: flat.length,
      itemListElement: flat.slice(0, 40).map((page, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: page.title,
        description: page.description,
        url: url(`/docs/${page.slug}`),
      })),
    },
  };
}

/**
 * The changelog, as data.
 *
 * Each note is a `SoftwareApplication` carrying `softwareVersion` and `releaseNotes`,
 * which is the vocabulary search engines already understand for "what changed in version
 * N" - rather than an `Article` per version, which describes the writing instead of the
 * software. Wrapped in an `ItemList` so the order is stated rather than inferred.
 */
export function changelog(
  releases: readonly { version: string; title: string; body: string; published: string }[],
): Node {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: `${SITE.name} release notes`,
    itemListOrder: "https://schema.org/ItemListOrderDescending",
    itemListElement: releases.map((release, index) => ({
      "@type": "ListItem",
      position: index + 1,
      item: {
        "@type": "SoftwareApplication",
        name: SITE.name,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Windows, macOS, Linux",
        url: url(`/versions/${encodeURIComponent(release.version)}`),
        softwareVersion: release.version,
        datePublished: release.published,
        releaseNotes: `${release.title}. ${release.body}`.slice(0, 900),
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      },
    })),
  };
}

/**
 * The questions people actually ask, answered in full sentences that stand alone.
 *
 * Written so each answer is quotable without its question - an answer engine lifting one
 * of these in isolation should still say something true and complete.
 */
export const FAQ: readonly { q: string; a: string }[] = [
  {
    q: "What is ADCode?",
    a: "ADCode is a free, ad-supported code editor with coding agents, integrated terminals, Git and project search. The desktop app can run threads in separate Git worktrees. Developers receive a share of eligible advertising revenue.",
  },
  {
    q: "How much does ADCode cost?",
    a: `The editor is free; no plan is required. AI pricing: ${PAYG_SUMMARY}. Prices are in USD before applicable tax. Every model's price is on the Pricing page.`,
  },
  {
    q: "Is the AI in ADCode free?",
    a: `Tagflow AI is free for every signed-in account, with no API key. Every other model is covered by a Builder, Pro or Max plan, or paid from USD credits at the price listed for it. Provider availability and context limits still apply. You can also connect your own provider or local model.`,
  },
  {
    q: "How much can you earn using ADCode?",
    a: `Advertisers pay a flat ${formatMicros(ECONOMICS.floorBlockMicros, 2)} per ${ECONOMICS.impressionsPerBlock} verified views. You receive ${ECONOMICS.revSharePercent}% of eligible ad revenue. Earnings depend on how many cards qualify and the demand for your audience. No amount is guaranteed.`,
  },
  {
    q: "Does ADCode read my source code?",
    a: "ADCode 3.1 selects sponsored cards with generic programming language and framework tags. It leaves source code, file paths, project names and chat messages out of ad requests. Classic versions may also offer a separate opt-in for sponsored replies. AI requests and cloud workspaces process project data separately. See the privacy policy for details.",
  },
  {
    q: "Is ADCode open source?",
    a: "Yes. The ADCode 3 desktop source is available under the MIT License on the main branch of github.com/bluethenics/adcode. The website/main branch contains the website, ad server and classic editor under the Apache License 2.0. Check the licence and branding guidance for the code you use. The server verifies each receipt before crediting earnings.",
  },
  {
    q: "When does ADCode show ads?",
    a: "The desktop app can show a sponsored card while you use it. Cards pause while the app is in the background. You can reduce the frequency or turn them off under Settings → ADCode account → Sponsored cards.",
  },
  {
    q: "How are ADCode earnings tracked?",
    a: "Every credit is a row on an append-only ledger visible in the editor and on the web dashboard. Entries are never edited or deleted; a correction is recorded as a separate reversal that references the original, so the full history stays auditable.",
  },
  {
    q: "What platforms does ADCode run on?",
    a: "Use ADCode in your browser at web.bluethenics.com or install the desktop app. Get ADCode for Windows from the Microsoft Store. Mac and Linux downloads come from GitHub. Existing Windows Setup and Portable installations can still use GitHub releases. The download page lists both Mac chips, the Linux AppImage and the .deb.",
  },
];

/**
 * A landing page, as data.
 *
 * Two nodes rather than one, because the page is two things and a search engine treats
 * them differently. The `Article` is the writing - what gets a `dateModified` and an
 * author. The `WebPage` is the address, and it is the node `breadcrumb` and `isPartOf`
 * hang off. Emitting only the article leaves the URL itself undescribed; emitting only
 * the page leaves the writing undated, which is what makes a comparison look stale.
 *
 * Comparison pages carry `about` for both products. Naming the competitor as an entity is
 * not a courtesy - it is what lets "Cursor alternative" resolve to this page rather than
 * to whatever else mentions the word, and an answer engine asked to compare the two has
 * the pair stated rather than inferred from prose.
 */
export function landingArticle(page: {
  slug: string;
  title: string;
  description: string;
  heading: string;
  lede: string;
  updated: string;
  comparison?: { subject: string };
}): Node {
  const path =
    page.comparison === undefined ? `/${page.slug}` : `/compare/${page.slug}`;

  const about: Node[] = [{ "@id": url("/#app") }];
  if (page.comparison !== undefined) {
    about.push({
      "@type": "SoftwareApplication",
      name: page.comparison.subject,
      applicationCategory: "DeveloperApplication",
    });
  }

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Article",
        "@id": url(`${path}#article`),
        headline: page.title,
        description: page.description,
        alternativeHeadline: page.heading,
        abstract: page.lede,
        image: [url("/opengraph-image.png")],
        dateModified: page.updated,
        datePublished: page.updated,
        inLanguage: SITE.locale,
        mainEntityOfPage: { "@id": url(path) },
        publisher: { "@id": url("/#organization") },
        author: { "@id": url("/#organization") },
        about,
      },
      {
        "@type": "WebPage",
        "@id": url(path),
        url: url(path),
        name: page.title,
        description: page.description,
        isPartOf: { "@id": url("/#website") },
        primaryImageOfPage: { "@type": "ImageObject", url: url("/opengraph-image.png") },
      },
    ],
  };
}

/**
 * Installing the editor, as steps.
 *
 * `HowTo` is the vocabulary for "how do I install X", which is a query the download page
 * answers in prose and could not previously be quoted from. Each step names the command
 * rather than describing it, because a step whose text is "run the installer" is one an
 * answer engine cannot turn into anything useful.
 */
export function installHowTo(
  steps: readonly { name: string; text: string }[],
): Node {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: `How to install ${SITE.name}`,
    description: `Install ${SITE.name} on Windows from the Microsoft Store or download the macOS and Linux packages from GitHub.`,
    totalTime: "PT2M",
    supply: [],
    tool: [{ "@type": "HowToTool", name: "A Windows 10, Windows 11 or x86_64 Linux computer" }],
    step: steps.map((step, index) => ({
      "@type": "HowToStep",
      position: index + 1,
      name: step.name,
      text: step.text,
      url: `${url("/versions")}#step-${String(index + 1)}`,
    })),
  };
}
