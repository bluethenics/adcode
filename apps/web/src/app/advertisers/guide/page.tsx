import { ArrowRight } from "lucide";
import Link from "@/components/IntentLink";
import { Reader } from "@/components/Reader";
import { Icon } from "@/components/Icon";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { pageMetadata } from "@/lib/seo";
import { publicPages } from "@/lib/publicPages";
import { FLOOR, budgetExamples } from "@/lib/advertisers";

const page = publicPages.campaign;
export const metadata = pageMetadata(page);
const budgets = budgetExamples([10, 25, 100, 500]);

export default function CampaignGuide() {
  return (
    <Reader page={page} name="Campaign guide" parent={{ name: "Advertise", path: "/advertisers" }}>
      <header className="reader-head">
        <h1>Plan a developer ad campaign.</h1>
        <p>
          In ADCode 3.1 for desktop, a sponsored card appears in the corner of chat. You pay {FLOOR.block} per{" "}
          {FLOOR.views} verified views. A view requires four seconds on screen in a focused window.
          An earlier click can also qualify. ADCode verifies the receipt before billing.
        </p>
        <div className="reader-actions">
          <AdvertiseLink placement="guide-preview" href="/advertisers#build" className="ac-btn">
            Preview a card <Icon node={ArrowRight} />
          </AdvertiseLink>
          <Link className="textbtn" href="/advertisers/media-kit">
            Media kit
          </Link>
        </div>
      </header>
      <section className="reader-split">
        <h2>Start with one developer task</h2>
        <div className="reader-copy">
          <p>
            For a database tool, start with Backend in the campaign builder. Limit delivery by country
            if your product is available only in certain markets. ADCode 3.1 for desktop matches the
            current local project using broad tags. The file open on screen and the text in chat do
            not determine the audience.
          </p>
          <p>
            Choosing Backend and Web includes projects with either tag. A country filter applies to both.
            Leave project tags empty for a general campaign that can also reach people who switch off
            project matching.
          </p>
          <figure className="brief-example">
            <figcaption>Example campaign brief</figcaption>
            <dl>
              <div>
                <dt>Audience</dt>
                <dd>Developers building backend services</dd>
              </div>
              <div>
                <dt>Headline</dt>
                <dd>Find the query slowing down your app.</dd>
              </div>
              <div>
                <dt>Destination</dt>
                <dd>A working query analysis demo</dd>
              </div>
              <div>
                <dt>Goal</dt>
                <dd>A developer runs their first analysis</dd>
              </div>
            </dl>
          </figure>
          <p>
            Send the reader directly to the promised demo. Add a campaign tag to the URL so your own analytics
            can connect a visit to an activation.
          </p>
        </div>
      </section>
      <section className="reader-split">
        <h2>Estimate your reach</h2>
        <div className="reader-copy">
          <table className="budget-table">
            <caption>Estimated delivery at {FLOOR.cpm} per 1,000 verified views</caption>
            <thead>
              <tr>
                <th scope="col">Budget</th>
                <th scope="col">Verified views</th>
              </tr>
            </thead>
            <tbody>
              {budgets.map((row) => (
                <tr key={row.budget}>
                  <th scope="row">{row.budget}</th>
                  <td>{row.views.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            A developer can see more than one card. These estimates count views. Unique visitors, clicks and
            signups will vary. Narrow targeting can slow delivery.
          </p>
          <AdvertiseLink href="/advertisers#pricing" placement="guide-budget">
            Try another budget <Icon node={ArrowRight} />
          </AdvertiseLink>
        </div>
      </section>
      <section className="reader-split">
        <h2>Measure what happened</h2>
        <ol className="reader-list">
          <li>
            <h3>Check delivery</h3>
            <p>
              Compare verified views and spend in your <Link href="/portal">advertiser workspace</Link>. If
              the audience is too narrow, try expanding one region or technology at a time.
            </p>
          </li>
          <li>
            <h3>Test the headline</h3>
            <p>
              Keep the audience and destination fixed. Compare clicks divided by verified views for each
              version of the card.
            </p>
          </li>
          <li>
            <h3>Check the signup path</h3>
            <p>
              Divide campaign spend by the number of attributed signups. For example, if you spend $100 and
              get 20 signups, each signup costs $5.
            </p>
          </li>
        </ol>
      </section>
      <nav className="reader-next" aria-label="Advertiser resources">
        <AdvertiseLink placement="guide-start" href="/portal/campaigns/new">
          Start a campaign
        </AdvertiseLink>
        <Link href="/advertisers/api">Use the API or MCP</Link>
        <Link href="/advertisers#faq">Billing questions</Link>
      </nav>
    </Reader>
  );
}
