import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { DocsSearch } from "@/components/DocsSearch";
import { Buck } from "@/components/buck/Buck";
import { DocsSidebar } from "@/components/DocsSidebar";
import { JsonLd } from "@/components/JsonLd";
import { docsBySection, recentDocs } from "@/lib/docs";
import { breadcrumbs } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { Icon } from "@/components/Icon";
import { ArrowDown, ArrowRight } from "lucide";
import { AdvertiserCallout } from "@/components/advertisers/AdvertiserCallout";

export const metadata: Metadata = pageMetadata({
  path: "/docs",
  title: { absolute: "ADCode docs - guides for the free AI code editor" },
  socialTitle: "ADCode documentation",
  description:
    "Every ADCode feature explained in plain language - AI agents, chat, terminals, git, live preview and earnings: what each does, why you would use it, and how to start.",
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
  const total = sections.reduce((count, section) => count + section.pages.length, 0);

  /*
   * The shelf of newest writing, ahead of the reference. It is a first-class search
   * section rather than a separate block so it filters, counts, and clears with
   * everything else - a second list with its own rules would drift from the first.
   */
  const fresh = await recentDocs(4);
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
      <div className="dx">
        <DocsSidebar />
        <main className="dx-main dx-main--index">
          <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Documentation" }]} />
          <header className={query.trim() ? "dx-hero" : "dx-hero dx-hero--split"}>
            <div className="dx-hero-copy">
              <p className="dx-eyebrow">ADCode Docs <span>{total} pages</span></p>
              <h1>Every feature, explained</h1>
              <p className="dx-lede">
                Set up an agent, open a project or bring your work over from an earlier version.
              </p>
              <p className="dx-source">The ADCode 2.9 reference covers the classic editor.</p>
              <div className="dx-hero-actions">
                <Link className="btn btn-primary" href="/versions">Install ADCode <Icon node={ArrowDown} /></Link>
                <Link className="dx-text-link" href="/docs/whats-new-3-1">What&rsquo;s new in ADCode 3.1 <Icon node={ArrowRight} /></Link>
              </div>
              <p className="dx-launch">
                <span>Check your version in</span>
                <code>Settings → About</code>
              </p>
            </div>

            {!query.trim() && (
              <nav className="dx-start" aria-label="Getting started">
                <div className="dx-start-head">
                  <Buck mood="searching" size={56} interactive greet="greeting" label="Buck, reading the docs with you. Tap him." />
                  <div>
                    <h2>New here? Start with these</h2>
                    <p>From your first launch to a working project.</p>
                  </div>
                </div>
                <ol>
                  <li><Link href="/docs/installing-adcode"><span className="dx-start-n">1</span><span><strong>Install or update ADCode</strong><small>Choose a download for your computer.</small></span><Icon node={ArrowRight} className="dx-start-arrow" /></Link></li>
                  <li><Link href="/docs/getting-started-with-adcode"><span className="dx-start-n">2</span><span><strong>Open your first project</strong><small>Connect an agent and start a thread.</small></span><Icon node={ArrowRight} className="dx-start-arrow" /></Link></li>
                  <li><Link href="/docs/adcode-3-moving-from-2-9"><span className="dx-start-n">3</span><span><strong>Coming from ADCode 2.9?</strong><small>Bring your account and chats with you.</small></span><Icon node={ArrowRight} className="dx-start-arrow" /></Link></li>
                </ol>
              </nav>
            )}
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
                  ...(authored ? {} : { edition: "ADCode 2.9" }),
                })),
              })),
            ]}
          />

          <AdvertiserCallout topic="docs" />
        </main>
      </div>
    </>
  );
}
