import type { Metadata } from "next";
import { ArrowRight, ArrowUpRight } from "lucide";
import { Icon } from "@/components/Icon";
import { JsonLd } from "@/components/JsonLd";
import { breadcrumbs, faqPage } from "@/lib/schema";
import { pageMetadata } from "@/lib/seo";
import { SOURCE } from "@/lib/site";
import "../advertisers/advertisers.css";
import "./contribute.css";
import { AdvertiserCallout } from "@/components/advertisers/AdvertiserCallout";

export const metadata: Metadata = pageMetadata({
  path: "/contribute",
  title: "Contribute to ADCode: join as a GitHub collaborator",
  socialTitle: "Help build ADCode, the open-source AI code editor",
  description: "Find the ADCode desktop, website and ad server source on GitHub. See which branch to use, how to run the desktop app and where to propose a change.",
});

/** Opens a new GitHub issue asking to collaborate, so every request lands where the team reviews it. */
const COLLABORATE_URL = `${SOURCE.repo}/issues/new?${new URLSearchParams({
  title: "I'd like to collaborate on ADCode",
  body: [
    "**What I'd like to work on:**",
    "",
    "**Things I've built or contributed to (links):**",
    "",
    "**How much time I can give (roughly):**",
    "",
  ].join("\n"),
}).toString()}`;

const CONTRIBUTING_URL = `${SOURCE.repo}/blob/main/CONTRIBUTING.md`;
const REPO_NAME = SOURCE.repo.split("/").at(-1) ?? "adcode";
const ISSUES_URL = `${SOURCE.repo}/issues`;

const AREAS: readonly { id: string; title: string; where: string; body: string }[] = [
  { id: "chat", title: "Threads and agents", where: "main · apps/server, apps/web", body: "Work on how agents run, how threads share context and how the app displays progress and changes." },
  { id: "editor", title: "Desktop and editor", where: "main · apps/desktop, apps/web, packages/adcode-lsp", body: "Improve file editing, language support, the terminal, Git tools and desktop updates." },
  { id: "web", title: "Website and docs", where: "website/main · apps/web, docs/features/web", body: "Update the public site and guides. Keep instructions for earlier versions clearly marked." },
  { id: "ledger", title: "Ad server and ledger", where: "website/main · services/api", body: "Work on how the service checks receipts and records earnings. Cover changes with tests for both accepted and rejected receipts." },
];

const STEPS: readonly { title: string; body: string; code?: string }[] = [
  { title: "Run the desktop app", body: "Fork the repository and clone your fork. For the main branch, use Node 26.14.0 and Vite+. For the website, switch to website/main and follow that branch’s setup instructions.", code: "vp i\nvp run dev:desktop" },
  { title: "Pick something", body: "Take an open issue, or open one describing what you want to change. Small, focused changes are the quickest to review." },
  { title: "Check your changes", body: "For the desktop, run the changed-file checks. Open a pull request against the branch you started from and include your test results.", code: "vp run check:changed" },
];

const FAQ: readonly { q: string; a: string }[] = [
  { q: "Which source licence applies?", a: "The desktop app on main uses the MIT License. The website, ad server and classic editor on website/main use the Apache License 2.0. See the licence file on the branch you are working on." },
  { q: "How do I check a change locally?", a: "Start with the tests in the package you changed. For a visible change, run the app and try the affected flow. Include a screenshot or short recording with your pull request." },
  { q: "What makes a pull request easy to merge?", a: "One change at a time, tests that cover it, and for anything a person can see, a help entry and a docs guide in the same change. A feature nobody can find does not ship." },
  { q: "How do I become a collaborator?", a: "Press Ask to collaborate on this page. It opens a GitHub issue where you say what you would like to work on; the team reads every one and invites collaborators to the repository from there." },
];

export default function ContributePage() {
  return (
    <div className="adv-page contribute-page">
      <JsonLd data={breadcrumbs([{ name: "Home", path: "/" }, { name: "Contribute", path: "/contribute" }])} />
      <JsonLd data={faqPage(FAQ)} />

      <section className="adv-hero adv-wrap">
        <div className="adv-hero-copy">
          <p className="adv-eyebrow">Open source · MIT and Apache 2.0</p>
          <h1 className="adv-hero-title">Contribute to ADCode</h1>
          <p className="adv-hero-lede">The desktop app lives on <strong>main</strong>. For this website, the ad server and the classic editor, use <strong>website/main</strong> in the same repository.</p>
          <div className="adv-actions">
            <a className="adv-primary" href={COLLABORATE_URL} target="_blank" rel="noopener noreferrer">Ask to collaborate <Icon node={ArrowRight} /></a>
            <a className="adv-secondary" href={SOURCE.repo} target="_blank" rel="noopener noreferrer">Open the repository <Icon node={ArrowUpRight} /></a>
          </div>
        </div>
        <figure className="contribute-terminal" aria-label="Getting started from source">
          <figcaption>Your first run</figcaption>
          <pre tabIndex={0} role="region" aria-label="Desktop setup commands"><code>{`git clone https://github.com/<you>/${REPO_NAME}.git\ncd ${REPO_NAME}\nvp i\nvp run dev:desktop`}</code></pre>
        </figure>
      </section>

      <section className="contribute-areas adv-wrap" aria-labelledby="contribute-areas-heading">
        <h2 id="contribute-areas-heading">Where help counts most</h2>
        <div className="contribute-area-grid">
          {AREAS.map((area) => (
            <article key={area.id} className="contribute-area">
              <h3>{area.title}</h3>
              <p>{area.body}</p>
              <code>{area.where}</code>
            </article>
          ))}
        </div>
      </section>

      <section className="contribute-how adv-wrap" aria-labelledby="contribute-how-heading">
        <div>
          <h2 id="contribute-how-heading">From clone to pull request</h2>
          <ol className="contribute-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="contribute-step-number" aria-hidden="true">{index + 1}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  {step.code === undefined ? null : <pre><code>{step.code}</code></pre>}
                </div>
              </li>
            ))}
          </ol>
        </div>
        <aside className="contribute-links" aria-label="Contributor links">
          <h3>Before you start</h3>
          <ul>
            <li><a href={CONTRIBUTING_URL} target="_blank" rel="noopener noreferrer">Read CONTRIBUTING.md <Icon node={ArrowUpRight} /></a></li>
            <li><a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">Browse open issues <Icon node={ArrowUpRight} /></a></li>
            <li><a href="/docs">See what every feature does <Icon node={ArrowUpRight} /></a></li>
            <li><a href={SOURCE.licenceUrl} target="_blank" rel="noopener noreferrer">Desktop licence · {SOURCE.licence} <Icon node={ArrowUpRight} /></a></li>
            <li><a href={SOURCE.websiteLicenceUrl} target="_blank" rel="noopener noreferrer">Website licence · {SOURCE.websiteLicence} <Icon node={ArrowUpRight} /></a></li>
          </ul>
        </aside>
      </section>

      <section className="contribute-join adv-wrap" aria-labelledby="contribute-join-heading">
        <div className="contribute-join-card">
          <h2 id="contribute-join-heading">Join as a collaborator</h2>
          <p>Want to help regularly? Tell us what you would like to work on. Your request opens as a GitHub issue, the team reads every one, and collaborators are invited to the repository from there.</p>
          <a className="adv-primary" href={COLLABORATE_URL} target="_blank" rel="noopener noreferrer">Ask to collaborate <Icon node={ArrowRight} /></a>
        </div>
      </section>

      <div className="adv-wrap"><AdvertiserCallout topic="community" /></div>

      <section className="contribute-faq adv-wrap" aria-labelledby="contribute-faq-heading">
        <h2 id="contribute-faq-heading">Questions</h2>
        <dl>
          {FAQ.map((item) => (
            <div key={item.q}>
              <dt>{item.q}</dt>
              <dd>{item.a}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
