import { ArrowUpRight } from "lucide";
import Link from "@/components/IntentLink";
import { Icon } from "@/components/Icon";
import { Reader } from "@/components/Reader";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { pageMetadata } from "@/lib/seo";
import { publicPages } from "@/lib/publicPages";
import { PARENT, TEAM, SOURCE, ECONOMICS } from "@/lib/site";

const page = publicPages.about;
export const metadata = pageMetadata(page);

export default function AboutPage() {
  return (
    <Reader name="About us" type="AboutPage" page={page}>
      <header className="reader-head about-head">
        <div>
          <h1>About ADCode</h1>
          <p>
            We’re {PARENT.name}, the independent software studio behind ADCode. We build a code editor where
            developers can choose their agents, see what changed and decide what goes into their project.
          </p>
          <div className="reader-actions">
            <a className="ac-btn" href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">
              Talk to the team <Icon node={ArrowUpRight} />
            </a>
            <Link className="textbtn" href="/product">
              Explore the editor
            </Link>
          </div>
        </div>
        <figure>
          <img src={TEAM.portrait} alt={TEAM.founder} width="320" height="320" />
          <figcaption>
            <strong>{TEAM.founder}</strong>Founder, ADCode
          </figcaption>
        </figure>
      </header>
      <section className="reader-split">
        <h2>Why we built it</h2>
        <div className="reader-copy">
          <p>
            A coding agent can write a patch quickly. The developer still has to work out what it touched,
            whether the tests passed and how it fits with everyone else’s work.
          </p>
          <p>
            ADCode keeps the conversation, editor, terminal and Git changes together. You can{" "}
            <Link href="/docs/multi-agent-worktrees-and-providers">run two tasks in separate worktrees</Link>{" "}
            and check each result before merging.
          </p>
          <p>
            Read <a href={PARENT.productUrl}>the studio’s overview of ADCode</a> or browse{" "}
            <a href={PARENT.url}>Bluethenics</a>.
          </p>
        </div>
      </section>
      <section className="reader-split">
        <h2>How ADCode is funded</h2>
        <div className="reader-copy">
          <p>
            Developers can use the editor for free. Optional{" "}
            <Link href="/pricing">AI subscriptions and credits</Link> pay for access to hosted models.
          </p>
          <p>
            Advertisers pay for verified views of sponsored cards. The developer receives{" "}
            {String(ECONOMICS.revSharePercent)}% of eligible view revenue. You can adjust the frequency or
            turn cards off in Settings. Read{" "}
            <Link href="/docs/why-the-ledger-is-append-only">how the earnings ledger works</Link>.
          </p>
        </div>
      </section>
      <section className="reader-split">
        <h2>Check our work</h2>
        <div className="reader-copy">
          <p>
            Review the <a href={SOURCE.repo}>public source code</a>, the{" "}
            <a href={SOURCE.licenceUrl}>desktop license ({SOURCE.licence})</a>, the{" "}
            <a href={SOURCE.websiteLicenceUrl}>website license ({SOURCE.websiteLicence})</a> and the{" "}
            <Link href="/contribute">contribution guide</Link>. Each{" "}
            <Link href="/versions#releases">release note</Link> records what changed.
          </p>
          <p>
            For data handling and account rules, read the <Link href="/privacy">privacy policy</Link> and{" "}
            <Link href="/terms">terms</Link>. Check <Link href="/status">service status</Link> for model
            availability and incidents.
          </p>
        </div>
      </section>
      <nav className="reader-next" aria-label="Contact and resources">
        <Link href="/support">Get support</Link>
        <AdvertiseLink placement="about" href="/advertisers">
          Advertise with us
        </AdvertiseLink>
        <Link href="/advertisers/media-kit">Media kit</Link>
      </nav>
    </Reader>
  );
}
