import { AdvertiserBand } from "./advertisers/AdvertiserBand";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import Link from "@/components/IntentLink";
import { Suspense } from "react";
import { WebsiteAnalytics } from "@/components/WebsiteAnalytics";
import { COMPARE_PREFIX, comparisons, guides, landingPath } from "@/lib/landings";
import { PARENT, SITE, SOURCE, TEAM, WEB_VERSION_URL } from "@/lib/site";
import { MotionSwitch } from "@/components/ascii/SiteMotion";

/**
 * The footer, and the only route to the landing pages.
 *
 * Those pages are written to be arrived at from a search result, which means nothing on
 * the site links to them - and a page with no internal links is one a crawler discovers
 * from the sitemap, treats as unimportant because the site itself never points at it, and
 * recrawls rarely. A sitemap says a URL exists; an internal link says it matters. The
 * footer is where a site says that about pages that do not belong in the nav.
 *
 * The studio line is not decoration either. `schema.ts` asserts `parentOrganization` and
 * `bluethenics.com` asserts the matching `subOrganization`; a visible, followed link
 * between the two hosts is what stops that pair of claims being two sites talking to
 * themselves. It is deliberately not `rel="nofollow"` - the relationship is real and the
 * link is the evidence for it.
 */
export function Footer() {
  return (
    <footer className="marketplace-footer">
      <AdvertiserBand />
      <div className="marketplace-wrap footer-grid">
        <nav aria-label="Product">
          <h2>Product</h2>
          <Link href="/product">Product tour</Link>
          <Link href="/online-ai-code-editor">Browser editor</Link>
          <Link href="/versions">Download</Link>
          <Link href="/versions#releases">Release notes</Link>
          <Link href="/pricing">Pricing</Link>
          <Link href="/status">Status</Link>
          <Link href="/providers">Model providers</Link>
          <Link href="/ai-models">AI models</Link>
          <a href={WEB_VERSION_URL}>Launch ADCode Web</a>
        </nav>

        <nav aria-label="Guides">
          <h2>Guides</h2>
          <Link href="/faq">Frequently asked questions</Link>
          <Link href="/docs">Documentation</Link>
          <Link href="/docs/design-with-an-agent">Design with an agent</Link>
          <Link href="/docs/adcode-3-studio-guide">Editor tour</Link>
          {guides().map((page) => (
            <Link key={page.slug} href={landingPath(page)}>
              {page.heading}
            </Link>
          ))}
        </nav>

        <nav aria-label="Comparisons">
          <h2>Compare</h2>
          <Link href={COMPARE_PREFIX}>All comparisons</Link>
          {comparisons().map((page) => (
            <Link key={page.slug} href={landingPath(page)}>
              {page.heading}
            </Link>
          ))}
        </nav>

        <nav aria-label="Advertisers">
          <h2>Advertise</h2>
          <AdvertiseLink placement="footer" href="/advertisers">
            Advertise on ADCode
          </AdvertiseLink>
          <AdvertiseLink placement="footer-start" href="/portal/campaigns/new">
            Start a campaign
          </AdvertiseLink>
          <Link href="/advertisers#pricing">Advertising prices</Link>
          <Link href="/advertisers/guide">Campaign guide</Link>
          <Link href="/advertisers/media-kit">Media kit</Link>
          <Link href="/advertisers/api">Advertiser API and MCP</Link>
          <Link href="/portal">Advertiser workspace</Link>
          <Link href="/invite">Refer an advertiser</Link>
        </nav>

        <nav aria-label="Company">
          <h2>Company</h2>
          <Link href="/about">About us</Link>
          <a href={PARENT.url}>{PARENT.name}</a>
          <a href={SOURCE.repo}>Source code</a>
          <Link href="/contribute">Contribute</Link>
          <Link href="/support">Support</Link>
          <a href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">
            Talk to the team
          </a>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="/feed.xml">RSS feed</a>
          <a href="/llms.txt">For language models</a>
        </nav>
      </div>

      <div className="marketplace-wrap footer-base">
        <span>
          © {new Date().getFullYear()} {SITE.name}. A <a href={PARENT.url}>{PARENT.name}</a> product. Desktop{" "}
          <a href={SOURCE.licenceUrl}>{SOURCE.licence}</a> · Website{" "}
          <a href={SOURCE.websiteLicenceUrl}>{SOURCE.websiteLicence}</a>.
        </span>
        {/* Here rather than after the footer, where its button floated on the page on its
            own. The consent card it opens is fixed-position, so placement moves nothing else. */}
        <Suspense fallback={null}>
          <WebsiteAnalytics />
        </Suspense>
        <MotionSwitch />
      </div>
    </footer>
  );
}
