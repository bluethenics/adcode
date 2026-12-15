import { ArrowRight, Plus } from "lucide";
import { FAQ } from "@/lib/schema";
import { Icon } from "./Icon";
import Link from "./IntentLink";

// Use the same questions and answers as the homepage FAQPage structured data.
export function HomeFaq() {
  return (
    <section className="ac-wrap home-explore" id="faq" aria-labelledby="faq-heading">
      <div>
        <h2 id="faq-heading">The things people ask first.</h2>
        <Link className="textbtn" href="/faq">
          Search answers <Icon node={ArrowRight} />
        </Link>
      </div>
      <div className="answer-search">
        {FAQ.map((item, index) => (
          <details key={item.q} name="home-faq" open={index === 0}>
            <summary>
              {item.q} <Icon node={Plus} />
            </summary>
            <p>{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
