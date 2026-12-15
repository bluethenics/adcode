import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight } from "lucide";
import Link from "@/components/IntentLink";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { MatchOffer } from "@/components/advertisers/MatchOffer";
import { HomeCtas } from "@/components/HomeCtas";
import { HomeEstimate } from "@/components/HomeEstimate";
import { HomeFaq } from "@/components/HomeFaq";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { LiveImpressionsCounter } from "@/components/LiveImpressionsCounter";
import { ProductScreens } from "@/components/ProductScreens";
import { StickyInstall } from "@/components/StickyInstall";
import { Studio } from "@/components/studio/Studio";
import { FLOOR } from "@/lib/advertisers";
import { PLANS_ON_SALE, price } from "@/lib/pricing";
import { FAQ, faqPage, softwareApplication } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { ECONOMICS, SITE } from "@/lib/site";
import { readHeroLead } from "@/lib/siteHomeRead";
import "./home-studio.css";

export const metadata: Metadata = pageMetadata({
  path: "/",
  title: { absolute: "ADCode — Free AI code editor for Claude Code, Codex and more" },
  socialTitle: "Run coding agents side by side",
  description: SITE.description,
});

// The browser or desktop lead is chosen in Admin → Analytics → Conversion.
export const revalidate = 60;

export default async function Home() {
  const lead = await readHeroLead();
  return (
    <>
      <JsonLd data={softwareApplication()} />
      <JsonLd data={faqPage(FAQ)} />
      <Studio lead={lead} />
      <div className="ac studio-home">
        <section className="ac-wrap home-explore workbench-tour" aria-labelledby="product-explained">
          <div>
            <h2 id="product-explained">From a prompt to a pull request.</h2>
            <p>
              Start two tasks on separate branches. Open the changed files, trace a line back to its commit
              and run your tests in the built-in terminal. You choose what to merge.
            </p>
            <Link className="textbtn" href="/product">
              Take the product tour <Icon node={ArrowRight} />
            </Link>
            <nav aria-label="Try a workflow">
              <Link href="/docs/multi-agent-worktrees-and-providers">
                Run agents in separate worktrees <Icon node={ArrowUpRight} />
              </Link>
              <Link href="/docs/built-in-editor-lsp-and-git-blame">
                Review and test a change <Icon node={ArrowUpRight} />
              </Link>
              <Link href="/docs/adcode-3-phone-remote">
                Follow a thread from your phone <Icon node={ArrowUpRight} />
              </Link>
            </nav>
          </div>
          <ProductScreens />
        </section>
        <section id="free" className="ac-wrap home-explore funding" aria-labelledby="share-heading">
          <div>
            <h2 id="share-heading">Your attention. Your share.</h2>
            <p>
              The editor is free. Turn on sponsored cards and receive {String(ECONOMICS.revSharePercent)}% of
              eligible ad revenue. Check each credit in your dashboard or turn cards off in Settings.
            </p>
            <Link className="textbtn" href="/earn-while-you-code">
              How earnings work <Icon node={ArrowUpRight} />
            </Link>
            <LiveImpressionsCounter />
          </div>
          <div>
            <h3>Free AI included</h3>
            <p>
              Sign in to use Tagflow AI without an API key. Connect your own provider or use a local model.
              External providers may charge separately.
            </p>
            <dl aria-label="Optional monthly AI plans">
              {PLANS_ON_SALE.map((plan) => (
                <div key={plan.name}>
                  <dt>{plan.name}</dt>
                  <dd>
                    <strong>{price(plan.priceCents)}</strong> / month
                  </dd>
                </div>
              ))}
            </dl>
            <Link className="textbtn" href="/pricing">
              Compare plans and pay-as-you-go credits <Icon node={ArrowRight} />
            </Link>
          </div>
        </section>
      </div>
      <HomeEstimate>
        <div>
          <h2 id="advertise-heading">Reach developers in their editor.</h2>
          <p>
            Choose languages, tools and countries. A sponsored card counts after four seconds in a focused
            editor. Every campaign pays {FLOOR.block} per {FLOOR.views} verified views.
          </p>
          <MatchOffer />
          <div className="ad-options">
            <AdvertiseLink placement="home-ad-preview" className="textbtn" href="/advertisers">
              Advertise on ADCode <Icon node={ArrowRight} />
            </AdvertiseLink>
            <AdvertiseLink placement="home-media-kit" className="textbtn" href="/advertisers/media-kit">
              Media kit <Icon node={ArrowUpRight} />
            </AdvertiseLink>
          </div>
        </div>
      </HomeEstimate>
      <div className="ac studio-home">
        <HomeFaq />
        <section className="ac-wrap closing-cta" aria-labelledby="start-heading">
          <div>
            <h2 id="start-heading">
              Your next idea.
              <br />
              Built with free AI.
            </h2>
            <p>Start in your browser or download ADCode for Windows, macOS and Linux.</p>
          </div>
          <HomeCtas place="closing" lead={lead} />
        </section>
        <aside className="ac-wrap home-publisher">
          <span>
            ADCode is built by <Link href="/about">Bluethenics</Link>.
          </span>
          <Link href="/docs/whats-new-3-1">
            What’s new in 3.1 <Icon node={ArrowRight} />
          </Link>
        </aside>
      </div>
      <StickyInstall webFirst={lead === "browser"} />
    </>
  );
}
