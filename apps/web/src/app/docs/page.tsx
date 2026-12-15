import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { DocsSearch } from "@/components/DocsSearch";
import { DocsSidebar } from "@/components/DocsSidebar";
import { JsonLd } from "@/components/JsonLd";
import { docsBySection, recentDocs } from "@/lib/docs";
import { breadcrumbs, docsCollection } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { Icon } from "@/components/Icon";
import { ArrowRight } from "lucide";
import { AdvertiserCallout } from "@/components/advertisers/AdvertiserCallout";

export const metadata: Metadata = pageMetadata({
  path: "/docs",
  title: { absolute: "ADCode 3.1 guides, release notes and help" },
  socialTitle: "ADCode 3.1 documentation and user guides",
  description:
    "Learn to use ADCode 3.1 with screenshots. Install and update the editor, bring in 2.9 chats, run agents in Git worktrees and check AI credits or earnings.",
});

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/*
 * `?q=` is read on the server and handed to the search field as its initial query.
 *
 * The client-side filter already existed; what this adds is that the *URL* performs the
 * search. That is the difference between a search box and a searchable site: a query can
 * be linked to, shared, and reopened, and - the reason it is here - `webSite()` can
 * declare a `SearchAction` pointing at this template without the claim being false. Google
 * checks that the URL a SearchAction constructs really returns filtered results, and a
 * page that only filters after hydration does not pass.
 *
 * The cost, stated because it is real: reading `searchParams` opts this one route out of
 * static rendering. It is not free and it is not much - the upstream `/v1/posts` fetch is
 * still revalidate-cached, so what a request pays for is a React render of an index page,
 * and the ~100 `/docs/<slug>` pages that make up the crawlable bulk are untouched.
 * `metadata.alternates.canonical` stays pinned to `/docs` so the parameterised URLs
 * consolidate onto one address rather than becoming a hundred thin near-duplicates.
 */
const firstParam = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? (value[0] ?? "") : (value ?? "");

/*
 * "Sep 16, 2026". Pinned to UTC so the shelf reads the same on every server and every
 * reader - the stored value is a bare ISO day with no zone to interpret.
 */
const formatDay = (isoDay: string): string =>
  new Date(`${isoDay}T00:00:00Z`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export default async function DocsIndex({ searchParams }: Props) {
  const query = firstParam((await searchParams)["q"]).slice(0, 120);
  const sections = await docsBySection();

  /*
   * The shelf of newest writing, ahead of the reference. It is a first-class search
   * section rather than a separate block so it filters, counts, and clears with
   * everything else - a second list with its own rules would drift from the first.
   */
  const fresh = await recentDocs(7);
  const shelf =
    fresh.length === 0
      ? []
      : [
          {
            title: "New in the docs",
            pages: fresh.map((page) => ({
              slug: page.slug,
              title: page.title,
              description: page.description,
              meta: formatDay(page.published),
            })),
          },
        ];

  return (
    <>
      <JsonLd
        data={breadcrumbs([
          { name: "Home", path: "/" },
          { name: "Documentation", path: "/docs" },
        ])}
      />
      <JsonLd data={docsCollection(sections)} />
      <div className="dx">
        <DocsSidebar />
        <div className="dx-main dx-main--index">
          <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Documentation" }]} />
          <header className="dx-hero ac-guides-header">
            <h1>ADCode guides</h1>
            <p className="dx-lede">
              Find a guide for your version. Check it in <strong>Settings → About</strong>.
            </p>
            <p className="dx-source">The ADCode 2.9 reference covers the classic editor.</p>
          </header>

          <DocsSearch
            initialQuery={query}
            sections={[
              ...shelf,
              ...sections.map((section) => ({
                title: section.title,
                pages: section.pages.map(({ slug, title, description, authored }) => ({
                  slug,
                  title,
                  description,
                  ...(!authored && { edition: "ADCode 2.9 reference" }),
                })),
              })),
            ]}
          >
            <nav aria-label="Getting started" className="ac-guide-links">
              <Link href="/docs/whats-new-3-1">
                What’s new in 3.1 <Icon node={ArrowRight} />
              </Link>
              <Link href="/docs/installing-adcode">
                Install or update <Icon node={ArrowRight} />
              </Link>
              <Link href="/docs/adcode-3-moving-from-2-9">
                Move from 2.9 <Icon node={ArrowRight} />
              </Link>
              <Link href="/docs/adcode-3-studio-guide">
                Tour the editor <Icon node={ArrowRight} />
              </Link>
              <Link href="/docs/adcode-in-your-browser">
                Work in the browser <Icon node={ArrowRight} />
              </Link>
              <Link href="/docs/design-with-an-agent">
                Design with an agent <Icon node={ArrowRight} />
              </Link>
              <Link href="/docs/multi-agent-worktrees-and-providers">
                Run agents in parallel <Icon node={ArrowRight} />
              </Link>
            </nav>
          </DocsSearch>

          <nav className="reader-next" aria-label="Other help">
            <Link href="/faq">Common questions</Link>
            <Link href="/versions#releases">Version history</Link>
            <Link href="/support">Contact support</Link>
          </nav>
          <AdvertiserCallout topic="docs" />
        </div>
      </div>
    </>
  );
}
