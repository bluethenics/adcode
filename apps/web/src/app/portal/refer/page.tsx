"use client";

import { SignInCard } from "@/components/SignInCard";
import { ReferAdvertiser } from "@/components/ReferAdvertiser";
import { PortalError, PortalSkeleton, usePortal } from "@/components/advertisers/portal/PortalShell";

/* How an invite turns into a share, in the order it happens. */
const STEPS = [
  { title: "Share your link", body: "Send it to a company whose product developers use. It is your ADCode invite, pointed at advertising." },
  { title: "They advertise", body: "They build and fund a campaign through your link, the same way you did." },
  { title: "You get a share", body: "A part of what they spend lands in your ADCode balance through the daily settlement, for the window shown with your link." },
] as const;

/**
 * Referring another advertiser, on its own page. The link and the rates come from
 * `/referrals` (ReferAdvertiser), which shows nothing when it cannot load, so the page
 * explains the offer itself and is never empty.
 */
export default function PortalRefer() {
  const portal = usePortal();

  if (portal.status === "checking" || portal.status === "loading") return <PortalSkeleton />;
  if (portal.status === "signed-out") return <div className="ap-signin"><SignInCard heading="Sign in to get your invite link" audience="advertiser" headingTag="h2" initialMode="in" /></div>;
  if (portal.status === "error") return <PortalError message={portal.error} onRetry={() => void portal.reload()} />;

  return (
    <>
      <header className="ap-page-head">
        <div>
          <h1>Refer and earn</h1>
          <p>Know another company that sells to developers? Bring them to ADCode and get a share of what they spend.</p>
        </div>
      </header>

      <ol className="ap-refer-steps">
        {STEPS.map((step) => (
          <li key={step.title}>
            <strong>{step.title}</strong>
            <span>{step.body}</span>
          </li>
        ))}
      </ol>

      <div className="ap-refer-link">
        <ReferAdvertiser />
        <p className="ap-note">Your link and its current rate appear here once your invite details load. If they do not, reload the page or ask <a className="ap-link" href="mailto:adcode.support@gmail.com">adcode.support@gmail.com</a>.</p>
      </div>
    </>
  );
}
