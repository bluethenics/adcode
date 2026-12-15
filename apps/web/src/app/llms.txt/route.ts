import { publicPages } from "@/lib/publicPages";
import { FAQ } from "@/lib/schema";
import { allPosts } from "@/lib/posts";
import { docsBySection } from "@/lib/docs";
import { landingIndex } from "@/lib/landings";
import { allReleases } from "@/lib/releases";
import { PARENT, SITE, SOURCE, WEB_VERSION_URL, url, ECONOMICS, formatMicros } from "@/lib/site";
import { FREE_WEEKLY_TOKENS, PAYG_SUMMARY, creditAmount } from "@/lib/pricing";

/**
 * `/llms.txt` - a plain-text summary for answer engines and assistants.
 *
 * An emerging convention rather than a standard, and cheap to serve: a model asked "what
 * is ADCode" is otherwise reconstructing an answer from rendered marketing HTML. Stating
 * the facts once, in order, makes a correct answer likelier than a confident wrong one.
 *
 * Deliberately the same numbers the pages show, read from the same module, because the
 * failure mode here is a machine-readable file that quietly disagrees with the site.
 */
export const dynamic = "force-static";
/** Kept rendered, and re-rendered at most once a minute so admin-panel publishing shows up. */
export const revalidate = 60;

export async function GET(): Promise<Response> {
  const posts = (await allPosts())
    .map((post) => `- [${post.title}](${url(`/docs/${post.slug}`)}): ${post.description}`)
    .join("\n");

  const resources = Object.values(publicPages)
    .map((page) => `- [${page.title}](${url(page.path)}) — ${page.description}`)
    .join("\n");

  const faq = FAQ.map((item) => `### ${item.q}\n\n${item.a}`).join("\n\n");

  /*
   * The pages written for a question rather than for a visitor.
   *
   * These are the ones an assistant asked "is there a free alternative to Cursor" should
   * be able to reach, and they are also where the honest concessions live - each
   * comparison names the case for choosing the other product. Listing them by their real
   * paths matters more here than anywhere else on the site: the previous version of this
   * file advertised `/download` and `/advertise`, both of which are redirect stubs, so
   * every machine that followed a link from it landed somewhere other than the page it
   * had been promised.
   */
  const pages = landingIndex()
    .map((page) => `- [${page.title}](${url(page.path)}): ${page.description}`)
    .join("\n");

  /*
   * The documentation index, grouped the way the sidebar groups it. One line per feature
   * with its plain-language sentence: enough for an assistant to answer "does ADCode do
   * X" and to know which page to read for the detail.
   */
  const docs = (await docsBySection())
    .map((section) => ({ ...section, pages: section.pages.filter((page) => !page.authored) }))
    .filter((section) => section.pages.length > 0)
    .map(
      (section) =>
        `### ${section.title}\n\n` +
        section.pages
          .map((page) => `- [${page.title}](${url(`/docs/${page.slug}`)}): ${page.description}`)
          .join("\n"),
    )
    .join("\n\n");

  const releaseLines = (await allReleases())
    .slice(0, 10)
    .map((release) => `- [${release.version}](${url(`/versions/${encodeURIComponent(release.version)}`)}) (${release.published}) — ${release.title}`)
    .join("\n");

  const text = `# ${SITE.name}

> ${SITE.description}

${SITE.name} is a free, ad-supported AI code editor in your browser and on Windows, macOS and Linux. It is
funded in part by advertisers, and it credits a share of eligible advertising
revenue to the developer using it.

## Key facts

- Pricing: the editor is free. AI pricing: ${PAYG_SUMMARY}. Every model's price is listed at https://adcode.bluethenics.com/pricing. Prices are USD before applicable tax.
- Compare plans, packs and free access: ${url("/pricing")}.
- ADCode 3.1 desktop includes integrated terminals, Git, language server diagnostics, file
  search, team activity on GitHub and phone access over Wi-Fi.
- Agents can edit across files, run tests and work in parallel in separate Git worktrees.
  Tagflow AI and other free included models share ${creditAmount(FREE_WEEKLY_TOKENS)} free credits each day. Paid models draw from a plan or USD credits. No API key is needed for included models. Provider availability and context limits apply.
  Your own provider key follows that provider's billing; local models run in the desktop app.
- Browser version: ${WEB_VERSION_URL}. Vibe mode in a private cloud workspace, with no personal cloud time limit. Sign in to start.
- Ad format: one small sponsored card in the corner of the window.
- Ad targeting: a fixed vocabulary of 45 generic tags for language, framework, tool, and
  platform. Source code, paths and project names are not used for ad targeting.
  AI requests and browser cloud workspaces process project data separately; see the privacy policy.
- Direct campaigns cost ${formatMicros(ECONOMICS.floorBlockMicros, 2)} per ${ECONOMICS.impressionsPerBlock} verified views. Developers receive ${ECONOMICS.revSharePercent}% of eligible revenue.
- Earnings record: an append-only ledger. Entries are never edited or deleted; corrections
  are recorded as reversals that reference the original entry.

## Publisher

${SITE.name} is published by ${PARENT.name} (${PARENT.url}), an independent software studio.
The studio's page about this product is ${PARENT.productUrl}.

## Source code

${SITE.name} is open source at ${SOURCE.repo}. Desktop (${SOURCE.licence}) ${SOURCE.licenceUrl}
Website, ad server and classic editor (${SOURCE.websiteLicence}) ${SOURCE.websiteLicenceUrl}

## Pages

${resources}
- [ADCode 3.1 release guide](${url("/docs/whats-new-3-1")}) — updates, notices, reports and migration from 2.9.
- [Plans and credits](${url("/pricing")}) — compare free access, daily credits and pay as you go.
- [Home](${url("/")}): what ADCode is and how earnings work.
- [Open in your browser](${WEB_VERSION_URL}): start a private cloud workspace with no download.
- [Download and releases](${url("/versions")}): Microsoft Store for Windows. GitHub for macOS, Linux and existing Windows Setup and Portable installs.
- [Advertise](${url("/advertisers")}): targeting, pricing, and verification for advertisers.
- [Documentation](${url("/docs")}) — ADCode 3.1 guides and a separate ADCode 2.9 classic reference.
- [Full text for machines](${url("/llms-full.txt")}): the complete text of every page in one file.
- [Status](${url("/status")}): live per-model uptime and error rates, with the incident log (machine-readable: ${url("/status/feed.xml")}).
- [Privacy](${url("/privacy")}): what is collected and what is not.
- [Terms](${url("/terms")}): the terms of use.

## Guides and comparisons

${pages}

## ADCode 2.9 reference

${docs}

## Guides and articles

${posts}

## Releases

${releaseLines.length === 0 ? "No releases published yet." : releaseLines}

## Frequently asked questions

${faq}
`;

  return new Response(text, {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "public, max-age=3600",
    },
  });
}
