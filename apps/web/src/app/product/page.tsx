import { ArrowRight, ArrowUpRight } from "lucide";
import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { ProductScreens } from "@/components/ProductScreens";
import { Reader } from "@/components/Reader";
import { pageMetadata } from "@/lib/seo";
import { publicPages } from "@/lib/publicPages";
import { ECONOMICS } from "@/lib/site";

const page = publicPages.product;
export const metadata = pageMetadata(page);

const workflow = [
  {
    title: "Give each task a thread",
    body: "Ask one agent to fix an empty chart and another to add tests. Each thread keeps its own instructions, context and proposed changes.",
    href: "/docs/adcode-3-studio-guide",
    link: "Start a thread",
  },
  {
    title: "Keep edits separate",
    body: "Use a new Git worktree when two agents might touch the same files. Each works in its own checkout. Review overlapping changes before combining branches.",
    href: "/docs/multi-agent-worktrees-and-providers",
    link: "Set up parallel worktrees",
  },
  {
    title: "Check the result",
    body: "Read the diff, run the relevant tests and open the preview. If the fix breaks another view, go back to the checkpoint and narrow the request before trying again.",
    href: "/docs/built-in-editor-lsp-and-git-blame",
    link: "Inspect a change",
  },
];
export default function ProductPage() {
  return (
    <Reader name="Product" page={page}>
      <header className="reader-head">
        <h1>What is ADCode?</h1>
        <p>
          ADCode is a free, open-source code editor for working with AI coding agents. Give Claude Code,
          Codex, Grok Build or OpenCode a task, then inspect the files, run tests and decide what to keep.
        </p>
        <div className="reader-actions">
          <Link className="ac-btn" href="/versions">
            Get ADCode <Icon node={ArrowRight} />
          </Link>
          <Link className="textbtn" href="/#product">
            Try the demo <Icon node={ArrowUpRight} />
          </Link>
        </div>
      </header>
      <ProductScreens />
      <section className="reader-split">
        <h2>From a bug report to a reviewed fix</h2>
        <ol className="reader-list">
          {workflow.map((item) => (
            <li key={item.href}>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
              <Link href={item.href}>
                {item.link} <Icon node={ArrowRight} />
              </Link>
            </li>
          ))}
        </ol>
      </section>
      <section className="reader-split">
        <h2>Which setup fits your work?</h2>
        <div className="reader-copy">
          <h3>On your computer</h3>
          <p>
            Choose <Link href="/versions">ADCode for Windows, macOS or Linux</Link> to work on local folders,
            use your terminal and connect agents you already have installed.
          </p>
          <h3>In your browser</h3>
          <p>
            For a GitHub change on a computer without your usual setup, use{" "}
            <Link href="/online-ai-code-editor">ADCode Web</Link>. Review the changes before sending a pull
            request.
          </p>
          <h3>With a team</h3>
          <p>
            <Link href="/docs/adcode-3-team-on-github">Team on GitHub</Link> shows when another person is
            working on the same files. Use{" "}
            <Link href="/docs/shared-project-memory">shared project memory</Link> for build commands,
            conventions and decisions you want agents to reuse.
          </p>
        </div>
      </section>
      <section className="reader-split">
        <h2>What does it cost?</h2>
        <div className="reader-copy">
          <p>
            The editor is free. You can connect your own provider, use included models or choose a paid plan.
            External providers may bill you separately. <Link href="/pricing">Compare credits and plans</Link>
            .
          </p>
          <p>
            Optional sponsored cards help fund ADCode. Developers receive {String(ECONOMICS.revSharePercent)}%
            of eligible revenue from verified views.{" "}
            <Link href="/earn-while-you-code">See how earnings work</Link> or{" "}
            <AdvertiseLink placement="product" href="/advertisers">
              preview a sponsored card
            </AdvertiseLink>
            .
          </p>
        </div>
      </section>
      <nav className="reader-next" aria-label="Explore ADCode">
        <Link href="/compare">Compare editors</Link>
        <Link href="/docs/design-with-an-agent">Design with an agent</Link>
        <Link href="/faq">Common questions</Link>
      </nav>
    </Reader>
  );
}
