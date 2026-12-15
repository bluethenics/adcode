import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowUpRight, Plus } from "lucide";
import { JsonLd } from "@/components/JsonLd";
import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { Reader } from "@/components/Reader";
import { getLanding, landingMetadata, landingPath, relatedLandings } from "@/lib/landings";
import { faqPage, webApplication } from "@/lib/schema";
import { WEB_VERSION_URL } from "@/lib/site";

const page = getLanding("online-ai-code-editor");
export const metadata: Metadata = page === null ? {} : landingMetadata(page);

export default function OnlineAiCodeEditorPage() {
  if (page === null) notFound();
  const path = landingPath(page);
  return (
    <Reader name="Browser editor" page={{ title: page.title, description: page.description, path }}>
      <JsonLd data={webApplication()} />
      <JsonLd data={faqPage(page.faq)} />
      <header className="reader-head">
        <h1>Code in your browser.</h1>
        <p>{page.lede}</p>
        <div className="reader-actions">
          <a className="ac-btn" href={WEB_VERSION_URL}>
            Open ADCode Web <Icon node={ArrowUpRight} />
          </a>
          <Link className="textbtn" href="/docs/adcode-in-your-browser">
            Read the setup guide
          </Link>
        </div>
      </header>
      <section className="reader-split">
        <h2>Try a small change</h2>
        <ol className="reader-list">
          <li>
            <h3>Open a project</h3>
            <p>
              Sign in and start a project or connect a GitHub repository you can access. Check that the files
              you need are in the browser workspace.
            </p>
          </li>
          <li>
            <h3>Give the assistant a specific task</h3>
            <p>
              For example, ask it to add a helpful message when a search returns no results. Specify which
              screen to change and ask it to keep the search box usable.
            </p>
          </li>
          <li>
            <h3>Read the diff</h3>
            <p>
              Review each changed file. Try a search with no matches and one with results. If you use GitHub,
              share the change in a pull request.
            </p>
          </li>
        </ol>
      </section>
      <section className="reader-split">
        <h2>Browser or desktop?</h2>
        <div className="reader-copy">
          {page.sections.map((section) => (
            <div key={section.heading}>
              <h3>{section.heading}</h3>
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          ))}
          <div className="reader-actions">
            <Link href="/versions">Get the desktop app</Link>
            <Link href="/pricing">Check plans and credits</Link>
          </div>
        </div>
      </section>
      <section className="reader-split">
        <h2>Browser editor FAQ</h2>
        <div className="answer-search">
          {page.faq.map(({ q, a }) => (
            <details key={q}>
              <summary>
                {q}
                <Icon node={Plus} />
              </summary>
              <p>{a}</p>
            </details>
          ))}
        </div>
      </section>
      <nav className="reader-next" aria-label="Related resources">
        {relatedLandings(page).map((related) => (
          <Link href={landingPath(related)} key={related.slug}>
            {related.heading}
          </Link>
        ))}
        <Link href="/product">Explore ADCode Studio</Link>
        <Link href="/support">Get help</Link>
        <AdvertiseLink placement="browser" href="/advertisers">
          Advertise in ADCode
        </AdvertiseLink>
      </nav>
    </Reader>
  );
}
