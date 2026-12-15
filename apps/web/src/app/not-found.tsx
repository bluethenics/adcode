import Link from "@/components/IntentLink";
import type { Metadata } from "next";
import { Mark } from "@/components/Mark";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false, follow: true },
};

export default function NotFound() {
  return (
    <section className="ac">
      <div className="ac-wrap sub">
        <Mark size={52} />
        <p className="deck">404</p>
        <h1>We couldn’t find that page.</h1>
        <div className="ac-links">
          <Link href="/#product">Open the editor demo</Link>
          <Link href="/docs">Search guides</Link>
          <Link href="/versions">Download ADCode</Link>
          <Link href="/advertisers">Preview an ad</Link>
          <Link href="/support">Contact support</Link>
        </div>
      </div>
    </section>
  );
}
