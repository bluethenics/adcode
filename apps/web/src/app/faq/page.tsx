import Link from "@/components/IntentLink";
import { AnswerSearch } from "@/components/AnswerSearch";
import { Reader } from "@/components/Reader";
import { JsonLd } from "@/components/JsonLd";
import { AdvertiseLink } from "@/components/advertisers/AdvertiseLink";
import { FAQ, faqPage } from "@/lib/schema";
import { url } from "@/lib/site";
import { publicPages } from "@/lib/publicPages";
import { pageMetadata } from "@/lib/seo";

const page = publicPages.faq;
export const metadata = pageMetadata(page);
export default function FaqPage() {
  return (
    <Reader page={page} name="FAQ">
      <JsonLd data={{ ...faqPage(FAQ), "@id": url(page.path + "#page") }} />
      <header className="reader-head">
        <h1>Frequently asked questions</h1>
        <p>Find out how the editor works, what AI usage costs and how ADCode handles sponsored cards.</p>
      </header>
      <div className="answer-layout">
        <AnswerSearch items={FAQ} />
        <nav aria-label="Detailed answers" className="reader-aside">
          <h2>Read more</h2>
          <Link href="/product">Product tour</Link>
          <Link href="/versions">Installation and releases</Link>
          <Link href="/online-ai-code-editor">Browser editor</Link>
          <Link href="/pricing">Plans and credits</Link>
          <Link href="/earn-while-you-code">Developer earnings</Link>
          <AdvertiseLink placement="faq" href="/advertisers/guide">
            Campaign guide
          </AdvertiseLink>
          <Link href="/privacy">Privacy policy</Link>
          <Link href="/about">About us</Link>
          <Link href="/support#cancel">Change or cancel a plan</Link>
          <Link href="/status">Service status</Link>
          <Link href="/support">Contact support</Link>
        </nav>
      </div>
    </Reader>
  );
}
