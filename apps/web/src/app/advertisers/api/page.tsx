import type { Metadata } from "next";
import { ArrowUpRight, KeyRound } from "lucide";
import Link from "@/components/IntentLink";
import { Breadcrumbs } from "@/components/Breadcrumbs";
import { DocsToc } from "@/components/DocsToc";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { API_REFERENCE_DESCRIPTION, API_REFERENCE_TITLE, apiReferenceMarkdown } from "@/lib/advertiserApiReference";
import { outlineDoc } from "@/lib/docsToc";
import { renderMarkdown } from "@/lib/markdown";
import { breadcrumbs } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { SITE_ORIGIN } from "@/lib/site";
import "../../docs/docs.css";
import "./api.css";

export const metadata: Metadata = pageMetadata({
  path: "/advertisers/api",
  title: "Advertiser API and MCP: reports, campaigns and conversions | ADCode",
  socialTitle: API_REFERENCE_TITLE,
  description: API_REFERENCE_DESCRIPTION,
});

/**
 * The advertiser API reference: the routes in services/api/src/advertiserApi*.ts, written for the
 * developer who wires them up. In the docs frame, without the docs sidebar: it is one long page.
 */
export default function AdvertiserApiPage() {
  const { html, outline } = outlineDoc(renderMarkdown(apiReferenceMarkdown(SITE_ORIGIN)));
  return (
    <>
      <JsonLd data={breadcrumbs([{ name: "Home", path: "/" }, { name: "Advertise", path: "/advertisers" }, { name: "API", path: "/advertisers/api" }])} />
      <div className="dx dx--solo">
        <main className="dx-main dx-main--doc">
          <article className="dx-article">
            <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Advertise", href: "/advertisers" }, { name: "API" }]} />
            <header className="dx-doc-head">
              <p className="dx-eyebrow">For advertisers and their developers</p>
              <h1>{API_REFERENCE_TITLE}</h1>
              <p className="dx-lede">{API_REFERENCE_DESCRIPTION}</p>
              <p className="dx-api-actions">
                <Link href="/portal/settings" className="dx-api-cta"><Icon node={KeyRound} />Make a key</Link>
                <Link href="/docs/ads-advertiser-api" className="dx-api-more">The plain-English guide<Icon node={ArrowUpRight} /></Link>
              </p>
            </header>
            <div className="prose dx-prose" dangerouslySetInnerHTML={{ __html: html }} />
          </article>
          <div className="dx-rail">
            <DocsToc items={outline} />
          </div>
        </main>
      </div>
    </>
  );
}
