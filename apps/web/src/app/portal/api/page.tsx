"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, ChartLine, Megaphone, Target, Workflow } from "lucide";
import { Icon } from "@/components/Icon";
import { SignInCard } from "@/components/SignInCard";
import { ApiKeys } from "@/components/advertisers/portal/ApiKeys";
import { PortalError, PortalSkeleton, usePortal } from "@/components/advertisers/portal/PortalShell";

/* What a key is for, in the four jobs the API does (lib/advertiserApiReference.ts). */
const USES = [
  { icon: ChartLine, title: "Reports", body: "Verified views, clicks, spend and conversions by day, campaign or card, as JSON or CSV." },
  { icon: Megaphone, title: "Campaigns", body: "Create, edit, pause and resume campaigns and add cards, with the same rules as this site." },
  { icon: Target, title: "Conversions", body: "Send sign-ups and sales from your server, so reports show what your cards brought in." },
  { icon: Workflow, title: "MCP", body: "Hand all of it to an AI agent such as Claude Code or Cursor." },
] as const;

/**
 * The advertiser API on its own page: what a key can do, and the keys themselves. It used to
 * sit under Settings, where nobody looking for "API" would think to open.
 */
export default function PortalApi() {
  const portal = usePortal();

  if (portal.status === "checking" || portal.status === "loading") return <PortalSkeleton />;
  if (portal.status === "signed-out") return <div className="ap-signin"><SignInCard heading="Sign in to manage API keys" audience="advertiser" headingTag="h2" initialMode="in" /></div>;
  if (portal.status === "error") return <PortalError message={portal.error} onRetry={() => void portal.reload()} />;

  return (
    <>
      <header className="ap-page-head">
        <div>
          <h1>API and agents</h1>
          <p>Run your campaigns from your own code, or let an AI agent do it over MCP. The API never moves money: credits and payments stay here, behind your sign-in.</p>
        </div>
        <Link href="/advertisers/api" className="ap-btn">API and MCP docs<Icon node={ArrowUpRight} /></Link>
      </header>

      <ul className="ap-uses">
        {USES.map((use) => (
          <li key={use.title}>
            <Icon node={use.icon} />
            <strong>{use.title}</strong>
            <span>{use.body}</span>
          </li>
        ))}
      </ul>

      {portal.advertiser === null ? (
        <div className="ap-empty">
          <h2>Keys come with your advertiser account</h2>
          <p>The account is made, named after your brand, when you launch your first campaign. Come back here afterwards to make a key.</p>
          <Link href="/portal/campaigns/new" className="ap-btn ap-btn-primary">Build my first campaign <Icon node={ArrowRight} /></Link>
        </div>
      ) : portal.advertiser.status === "suspended" ? (
        <div className="ap-empty">
          <h2>Keys are off while the account is suspended</h2>
          <p>Existing keys stop working until the account is active again. Email <a className="ap-link" href="mailto:adcode.support@gmail.com">adcode.support@gmail.com</a> about the suspension.</p>
        </div>
      ) : (
        <ApiKeys token={portal.token} preview={portal.preview} />
      )}
    </>
  );
}
