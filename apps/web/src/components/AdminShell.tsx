"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { SignInCard } from "./SignInCard";
import { SideIcon, SidebarGlyph, type SideNavIcon } from "./AppShell";
import { apiFetch, type AdminOverviewView } from "@/lib/api";
import { adminPreviewData, type AdminPreviewData } from "@/lib/adminPreview";
import { parseStatusView, type StatusView } from "@/lib/statusView";
import { Mark } from "./Mark";
import "./adminPanel.css";
import "./adminShell.css";
import "./adminConsole.css";
import { AdminPalette } from "./AdminPalette";
import { AdminLoader } from "./AdminLoader";
import { readCached, writeCached } from "@/lib/adminCache";
import { BannedAccount } from "@/components/BannedAccount";

/**
 * The admin panel's chrome.
 *
 * Fourth shape. The third put everything on one page behind eleven disclosures -
 * a "+" to unfold for every queue - which read as one enormous screen of collapsed
 * questions and made every job start with a scroll. This one goes the other way:
 * thirteen destinations in a grouped rail, one page per job, and the second level
 * (creatives vs feedback, payouts vs advertisers) is a real URL again, so a link,
 * the jump box, or the browser's back button lands exactly on the thing.
 *
 * The rail borrows the portal's iOS sidebar whole - same rows, same icons, same
 * sheet on a phone - with two additions of its own: a jump box for pasted ids, and
 * a count beside each queue that can block somebody, so "what needs me" is answered
 * without opening anything. Under 900px the rail leaves the layout and opens as a
 * sheet from the sidebar icon in the bar. The content fades in on every destination
 * change, which costs nothing and makes the panel feel like pages rather than swaps.
 *
 * The gate is the same convenience the rest of the app uses. It decides what renders;
 * the API re-checks the admin claim on every `/v1/admin/*` request, so editing your
 * way past this reaches endpoints that refuse you.
 */
export interface AdminNavItem {
  href: string;
  label: string;
  hint: string;
  icon: SideNavIcon;
  /** The `?tab=` this destination stands for. Absent means the page has a single view. */
  tab?: string;
  /** Which overview count belongs beside it, if any. */
  badge?: (counts: AdminOverviewView) => number;
  /** Lit on every tab of its page: the page has its own tabs, so one rail row stands for all of them. */
  wholePage?: boolean;
}

export interface AdminNavGroup {
  label: string;
  items: AdminNavItem[];
}

/*
 * Five clear groups organized by job — Command, Advertising, Money, Users & Growth, AI & Site.
 * Advertising has its own dedicated hub (/admin/ads) instead of living inside Money, and pages
 * with tabs of their own stand as a single clean row in the rail.
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: "Command",
    items: [
      { href: "/admin", label: "Overview", hint: "Queues, live ad health, growth pulse, and AI status", icon: "grid" },
      { href: "/admin/analytics", label: "Analytics", hint: "People, AI models, website traffic, and conversion", icon: "chart", wholePage: true },
      { href: "/admin/status", label: "Status & incidents", hint: "Public status page, incidents, and model uptime", icon: "clock" },
    ],
  },
  {
    label: "Advertising",
    items: [
      { href: "/admin/ads", label: "Ad health & delivery", hint: "Live traffic, errors, campaign diagnostics, advertisers, and Advertiser API health", icon: "target", wholePage: true },
      { href: "/admin/review", label: "Review creatives", hint: "Submitted ad cards waiting on approval", tab: "creatives", icon: "doc", badge: (c) => c.creativesWaiting },
      { href: "/admin/ad-networks", label: "Ad networks", hint: "Fallback ad partners, keys, and payout rates", icon: "globe" },
      { href: "/admin/safety", label: "Ad safety", hint: "Circuit breakers, integrity alerts, and held earnings", icon: "shield" },
      { href: "/admin/tools", label: "Test delivery", hint: "Send a test ad to one account without spending", icon: "wrench" },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/admin/money", label: "Payouts", hint: "Developer withdrawals to review and pay", tab: "payouts", icon: "card", badge: (c) => c.withdrawalsPending },
      { href: "/admin/money?tab=review", label: "Earnings review", hint: "Accounts held for unusual ad activity", tab: "review", icon: "shield" },
      { href: "/admin/money?tab=countries", label: "Payout countries", hint: "Eligible destinations and required bank fields", tab: "countries", icon: "globe" },
    ],
  },
  {
    label: "Users & growth",
    items: [
      { href: "/admin/people", label: "Users", hint: "Look up any account by uid or email", tab: "users", icon: "person" },
      { href: "/admin/abuse", label: "Abuse & bans", hint: "Suspensions, farmed domains, and blocks", icon: "shield" },
      { href: "/admin/retention", label: "Retention", hint: "Who returns, where new users drop, and why", icon: "chart", wholePage: true },
      { href: "/admin/campaigns", label: "Email campaigns", hint: "Drip messages sent through Resend", tab: "campaigns", icon: "send" },
      { href: "/admin/growth", label: "Growth", hint: "Sources, partners, invites, and share loops", tab: "overview", icon: "tag", wholePage: true },
    ],
  },
  {
    label: "AI & site",
    items: [
      { href: "/admin/tagflow", label: "Free models", hint: "Providers, models, allowances, plans, and usage", icon: "bubble" },
      { href: "/admin/models/applications", label: "Model requests", hint: "Providers and models people asked to add; the 2.x BYOK list is a tab there", icon: "list" },
      {
        href: "/admin/review?tab=feedback",
        label: "Feedback",
        hint: "Reports and questions sent from inside ADCode",
        tab: "feedback",
        icon: "bubble",
        badge: (c) => c.reportsOpen,
      },
      { href: "/admin/content", label: "Content", hint: "Blog posts, docs, releases, and in-app notices", tab: "writing", icon: "doc", wholePage: true },
      { href: "/admin/people?tab=admins", label: "Administrators", hint: "Who can access this admin panel", tab: "admins", icon: "shield" },
    ],
  },
];

/**
 * Where a pasted identifier should land.
 *
 * Every id in this system carries its own prefix, so the box can route on the value
 * rather than making somebody choose a category first - which is the step that makes a
 * search box slower than opening the page and using ctrl-F.
 */
export function jumpTarget(raw: string): string | null {
  const value = raw.trim();
  if (value === "") return null;

  const query = `q=${encodeURIComponent(value)}`;
  if (value.startsWith("wd-")) return `/admin/money?${query}`;
  if (value.startsWith("rep-")) return `/admin/review?tab=feedback&${query}`;
  if (value.startsWith("adv-") || value.startsWith("camp-")) {
    return `/admin/ads?tab=advertisers&${query}`;
  }
  // A uid, an address, or a name. People is also the right home for anything unrecognised:
  // almost every question that starts with a pasted string is a question about a person.
  return `/admin/people?${query}`;
}

const FOLD_KEY = "adcode.admin-rail-folded";
/** The phone dock's four destinations, by `href` in ADMIN_NAV. */
const DOCK = ["/admin", "/admin/ads", "/admin/money", "/admin/people"];

export function AdminShell({
  title,
  subtitle,
  tab,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Which `?tab=` of this page is showing; matches rail items to their destination. */
  tab?: string;
  /** Buttons that belong to this page, shown beside its title. */
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { user, loading, configured, isAdmin, adminLoading, adminError, retryAdmin, token, banned } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const [drawer, setDrawer] = useState(false);
  const [counts, setCounts] = useState<AdminOverviewView | null>(null);
  const [health, setHealth] = useState<StatusView["overall"] | null>(null);
  const [adHealthState, setAdHealthState] = useState<"operational" | "degraded" | "outage" | null>(null);
  const [adHealthLabel, setAdHealthLabel] = useState<string>("Checking ad engine…");
  const [jump, setJump] = useState("");
  const [palette, setPalette] = useState(false);
  // The rail folded to its icons, remembered per browser. A convenience, so storage may fail.
  const [folded, setFolded] = useState(false);
  useEffect(() => { try { setFolded(localStorage.getItem(FOLD_KEY) === "1"); } catch { /* private mode */ } }, []);
  const fold = (): void => setFolded((was) => { try { localStorage.setItem(FOLD_KEY, was ? "0" : "1"); } catch { /* private mode */ } return !was; });
  const jumpRef = useRef<HTMLInputElement>(null);
  // Development only: made-up data, so the panel can be built without an admin sign-in.
  const [preview, setPreview] = useState<AdminPreviewData | null>(null);
  useEffect(() => setPreview(adminPreviewData()), []);
  const admitted = isAdmin || preview !== null;

  const loadCounts = useCallback(async (signal: AbortSignal) => {
    const railKey = `admin:${user?.uid ?? "preview"}:rail`;
    // The rail's badges draw from the last copy at once, then catch up (lib/adminCache.ts).
    const cached = readCached<{ counts: AdminOverviewView | null; status: unknown; adState?: "operational" | "degraded" | "outage" | null; adSummary?: string }>(railKey);
    if (cached !== null) {
      if (cached.value.counts !== null) setCounts(cached.value.counts);
      if (cached.value.status != null) setHealth(parseStatusView(cached.value.status)?.overall ?? null);
      if (cached.value.adState !== undefined) setAdHealthState(cached.value.adState);
      if (cached.value.adSummary !== undefined) setAdHealthLabel(cached.value.adSummary);
    }
    const auth = await token();
    if (signal.aborted) return;
    const [found, status, adHealth] = await Promise.all([
      apiFetch<AdminOverviewView>({ path: "/admin/overview", token: auth, signal }),
      apiFetch<unknown>({ path: "/status", token: auth, signal }),
      apiFetch<{ overall: { state: "operational" | "degraded" | "outage"; summary: string } }>({ path: "/admin/ad-health?hours=1", token: auth, signal }),
    ]);
    if (signal.aborted) return;
    if (found.ok) setCounts(found.value);
    if (status.ok) setHealth(parseStatusView(status.value)?.overall ?? null);
    const nextAdState = adHealth.ok ? adHealth.value.overall.state : null;
    const nextAdSummary = adHealth.ok
      ? adHealth.value.overall.state === "operational" ? "Ad engine & API healthy" : adHealth.value.overall.summary
      : "Ad health unavailable";
    setAdHealthState(nextAdState);
    setAdHealthLabel(nextAdSummary);
    if (found.ok || status.ok || adHealth.ok) {
      writeCached(railKey, {
        counts: found.ok ? found.value : cached?.value.counts ?? null,
        status: status.ok ? status.value : cached?.value.status ?? null,
        adState: nextAdState,
        adSummary: nextAdSummary,
      }, Date.now());
    }
  }, [token, user?.uid]);

  useEffect(() => {
    if (!admitted) return;
    const controller = new AbortController();
    void loadCounts(controller.signal);
    return () => controller.abort();
  }, [admitted, loadCounts, preview]);

  /*
   * "/" jumps to the id box from anywhere in the panel, the way search works in most consoles.
   * Instant, no animation: it is a keyboard action somebody repeats all day.
   */
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey) && !event.altKey) {
        event.preventDefault();
        setPalette((open) => !open);
        return;
      }
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target !== null && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      event.preventDefault();
      jumpRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  /* The drawer is navigation: arriving anywhere - a new page or a new tab - closes it. */
  useEffect(() => { setDrawer(false); setPalette(false); }, [pathname, tab]);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setDrawer(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawer]);

  if (!configured && preview === null) {
    return (
      <section className="band">
        <div className="wrap">
          <div className="notice" data-tone="info">
            Sign-in isn&apos;t configured on this deployment yet.
          </div>
        </div>
      </section>
    );
  }

  // Signed in but not yet answered whether this is an admin: still loading, not a refusal.
  if (preview === null && (loading || (user !== null && adminLoading && !isAdmin))) {
    return (
      <section className="band">
        <div className="wrap">
          <AdminLoader label="Checking your access" shape="cards" />
        </div>
      </section>
    );
  }

  if (user === null && preview === null) {
    return (
      <section className="auth-screen">
        <div className="wrap">
          <SignInCard heading="Sign in to the admin panel" />
        </div>
      </section>
    );
  }

  /*
   * Signed in, but the server never answered whether this account is an administrator.
   *
   * This is not a refusal, and saying so was the bug: when the database or the API was
   * down, `/v1/me` failed, the failure was read as "isAdmin: false", and the founding
   * administrator was shown "Not an admin account" while every admin endpoint would
   * still have accepted her. Offer the question again instead.
   */
  if (banned && preview === null && user !== null) return <BannedAccount />;

  if (adminError !== null && preview === null && user !== null) {
    return (
      <section className="band">
        <div className="wrap">
          <div className="empty" role="alert">
            <h3>Couldn&apos;t check your access</h3>
            <p>
              You&apos;re signed in as <strong>{user.email ?? user.uid}</strong>, but the
              server didn&apos;t answer when we asked whether this account is an
              administrator.{" "}
              {adminError === "offline"
                ? "The request never reached it, so check your connection and try again."
                : adminError === "unauthenticated"
                  ? "It didn't accept the session token. Try again, or sign out and back in."
                  : "The error is on our side, and trying again is usually enough."}
            </p>
            <button type="button" className="btn btn-outline btn-small" onClick={retryAdmin}>
              Try again
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (!admitted && user !== null) {
    // The likeliest way to see this is to be the right person signed in the wrong way:
    // an administrator is an address in a table, honoured only when the token says the
    // provider verified it. See `AppShell` for the same distinction.
    const unverified = user.email !== null && !user.emailVerified;

    return (
      <section className="band">
        <div className="wrap">
          <div className="empty">
            <h3>{unverified ? "This address isn't verified" : "Not an admin account"}</h3>
            <p>
              {unverified ? (
                <>
                  You&apos;re signed in as <strong>{user.email}</strong> with a password, and
                  nobody has confirmed the address belongs to you. Sign out and use{" "}
                  <strong>Continue with Google</strong> instead.
                </>
              ) : (
                <>
                  <strong>{user.email ?? user.uid}</strong> isn&apos;t on the administrator
                  list.
                </>
              )}
            </p>
          </div>
        </div>
      </section>
    );
  }

  const isCurrent = (item: AdminNavItem): boolean =>
    pathname === item.href.split("?")[0] && (item.wholePage === true || item.tab === tab);

  const search = (
    <form
      className="admin-jump"
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        const target = jumpTarget(jump);
        if (target !== null) router.push(target);
      }}
    >
      <input
        ref={jumpRef}
        className="input"
        type="search"
        value={jump}
        placeholder="Jump to an id or email"
        aria-label="Jump to a uid, email or id"
        aria-keyshortcuts="/"
        onChange={(event) => setJump(event.target.value)}
      />
      <kbd className="admin-jump-key" aria-hidden="true">/</kbd>
    </form>
  );

  const rail = (
    <>
      {search}
      <nav className="app-side-nav" aria-label="Admin">
        {ADMIN_NAV.map((group) => (
          <div className="app-side-group" key={group.label}>
            <h2>{group.label}</h2>
            {group.items.map((item) => {
              const count = counts === null || item.badge === undefined ? 0 : item.badge(counts);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="app-side-item"
                  title={item.hint}
                  aria-current={isCurrent(item) ? "page" : undefined}
                  onClick={() => setDrawer(false)}
                >
                  <SideIcon name={item.icon} />
                  <span>{item.label}</span>
                  {count > 0 && (
                    <b className="admin-badge" aria-label={`${count} waiting`}>
                      {count > 99 ? "99+" : count}
                    </b>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      {/* Live health glance at the bottom of the rail: both Ad Engine and Included AI. */}
      <div className="admin-rail-health">
        <Link href="/admin/ads" className="admin-rail-status" data-state={adHealthState ?? "unknown"} title={adHealthLabel}>
          <i aria-hidden="true" />
          <span>{adHealthLabel}</span>
        </Link>
        <Link href="/admin/status" className="admin-rail-status" data-state={health?.state ?? "unknown"} title={health?.title ?? "Status unknown"}>
          <i aria-hidden="true" />
          <span>{health === null ? "AI status unknown" : health.state === "operational" ? "Included AI operational" : health.title}</span>
        </Link>
      </div>
      {/* The website's own nav steps aside on /admin, so the way out lives here. */}
      <Link href="/" className="admin-rail-exit"><span aria-hidden="true">←</span> Back to the website</Link>
    </>
  );

  // The phone's thumb row: the four places somebody opens most, each with its count.
  const dockItems = DOCK.map((href) => ADMIN_NAV.flatMap((group) => group.items).find((item) => item.href === href)!).filter(Boolean);

  return (
    <section className="admin">
      {/* The phone's chrome: one slim bar, one icon, never on a laptop. */}
      <div className="app-bar">
        <button
          type="button"
          className="app-bar-toggle"
          aria-label="Open the admin menu"
          aria-expanded={drawer}
          onClick={() => setDrawer((open) => !open)}
        >
          <SidebarGlyph />
        </button>
        <strong>{title}</strong>
        <button type="button" className="admin-bar-go" onClick={() => setPalette(true)} aria-label="Go to any admin page">
          <SideIcon name="list" /><span>Go to</span>
        </button>
      </div>

      {/*
        Always mounted below 900px so it can leave the way it came: the sheet slides back out
        and the scrim fades, instead of vanishing on the frame the state flips. `inert` keeps
        its links out of the tab order while it is closed.
      */}
      <div className="admin-sheet" data-open={drawer} inert={!drawer}>
        {/* The gesture people already try: a tap off the sheet dismisses it. */}
        <button
          type="button"
          className="admin-sheet-scrim"
          aria-label="Close the menu"
          tabIndex={-1}
          onClick={() => setDrawer(false)}
        />
        <div className="admin-sheet-panel" role="dialog" aria-modal="true" aria-label="Admin menu">{rail}</div>
      </div>

      <nav className="admin-dock" aria-label="Admin shortcuts">
        {dockItems.map((item) => {
          const count = counts === null || item.badge === undefined ? 0 : item.badge(counts);
          return (
            <Link key={item.href} href={item.href} className="admin-dock-item" aria-current={isCurrent(item) ? "page" : undefined}>
              <SideIcon name={item.icon} />
              <span>{item.label}</span>
              {count > 0 && <b className="admin-badge" aria-label={`${count} waiting`}>{count > 99 ? "99+" : count}</b>}
            </Link>
          );
        })}
        <button type="button" className="admin-dock-item" aria-expanded={drawer} onClick={() => setDrawer(true)}>
          <SidebarGlyph />
          <span>More</span>
        </button>
      </nav>

      <AdminPalette open={palette} onClose={() => setPalette(false)} />

      <div className="admin-layout" data-folded={folded}>
        <aside className="admin-rail">
          <div className="admin-rail-top">
            <Link href="/" className="workspace-brand" title="ADCode administration"><Mark size={28} /><span>ADCode<small>Administration</small></span></Link>
            <button type="button" className="admin-fold" onClick={fold} aria-pressed={folded} aria-label={folded ? "Expand the menu" : "Collapse the menu to icons"} title={folded ? "Expand the menu" : "Collapse the menu"}>
              <SidebarGlyph />
            </button>
          </div>
          <button type="button" className="admin-palette-open" onClick={() => setPalette(true)} title="Go to any page (Ctrl K)">
            <SideIcon name="list" /><span>Go to…</span><kbd aria-hidden="true">Ctrl K</kbd>
          </button>
          {rail}
        </aside>

        {/*
          Keyed on the destination, so turning a page replays the entrance rather than
          repainting in place. The motion is subtle; the "this is a new page" read is not.
        */}
        <div className="admin-content admin-page-in" key={`${pathname}#${tab ?? ""}`}>
          <header className="admin-head">
            <div>
              <h1>{title}</h1>
              {subtitle !== undefined && <p>{subtitle}</p>}
            </div>
            {actions !== undefined && <div className="admin-head-actions">{actions}</div>}
          </header>

          {children}
        </div>
      </div>
      {preview !== null && <PreviewSwitch current={preview} />}
    </section>
  );
}

/**
 * The preview mode's data switch, fixed at the bottom of the window. Development only, plain on
 * purpose - it is chrome, not part of the design under test - and switching reloads the page so
 * every section fetches the new dataset.
 */
function PreviewSwitch({ current }: { current: AdminPreviewData }) {
  const options: { id: AdminPreviewData | "off"; label: string }[] = [
    { id: "demo", label: "Demo data" },
    { id: "worst", label: "Worst case" },
    { id: "empty", label: "Empty" },
    { id: "off", label: "Off" },
  ];
  return (
    <div className="admin-preview-switch" role="group" aria-label="Preview data">
      {options.map((option) => (
        <a key={option.id} href={`?preview=${option.id}`} aria-current={option.id === current ? "true" : undefined}>
          {option.label}
        </a>
      ))}
    </div>
  );
}

/**
 * The second level, inside a page.
 *
 * Rendered as links with a `?tab=` rather than as component state, so a section can be
 * linked to - which is what makes the jump box able to land on feedback rather than on
 * the page that contains it.
 */
export function AdminTabs({
  tabs,
  active,
  base,
}: {
  tabs: { id: string; label: string; count?: number }[];
  active: string;
  base: string;
}) {
  return (
    <nav className="admin-tabs" aria-label="Section">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={`${base}?tab=${tab.id}`}
          className="admin-tab"
          aria-current={tab.id === active ? "page" : undefined}
          scroll={false}
        >
          {tab.label}
          {tab.count !== undefined && tab.count > 0 && (
            <b className="admin-badge">{tab.count > 99 ? "99+" : tab.count}</b>
          )}
        </Link>
      ))}
    </nav>
  );
}
