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
 * Six groups, seventeen doors - down from seven groups and twenty. A page with tabs of its own
 * (Growth, Content) is one entry here and lit on every tab, because its tabs are one click away
 * on the page itself; two rail rows for the same page was the clutter.
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: "Today",
    items: [
      { href: "/admin", label: "Overview", hint: "Every queue, at a glance", icon: "grid" },
      { href: "/admin/analytics", label: "Analytics", hint: "People, ads shown, and how the website converts", icon: "chart", wholePage: true },
      {
        href: "/admin/review?tab=feedback",
        label: "Feedback",
        hint: "Reports and questions from inside ADCode",
        tab: "feedback",
        icon: "bubble",
        badge: (c) => c.reportsOpen,
      },
      { href: "/admin/status", label: "Status page", hint: "Incidents and model health, in public", icon: "clock" },
    ],
  },
  {
    label: "People",
    items: [
      { href: "/admin/people", label: "Users", hint: "Search any account by uid or email, and act on it", tab: "users", icon: "person" },
      { href: "/admin/abuse", label: "Abuse and bans", hint: "Farmed accounts by domain and network, suspensions, blocked domains", icon: "shield" },
      { href: "/admin/retention", label: "Retention", hint: "Who stops coming back, where new people drop, and why", icon: "chart", wholePage: true },
      { href: "/admin/campaigns", label: "Email campaigns", hint: "Write a message, cap it, and send it a few a day", tab: "campaigns", icon: "send" },
      { href: "/admin/people?tab=admins", label: "Administrators", hint: "Who can operate this panel", tab: "admins", icon: "shield" },
    ],
  },
  {
    label: "AI",
    items: [
      { href: "/admin/tagflow", label: "Free models", hint: "Server connections, models, allowances, plans and usage", icon: "bubble" },
      { href: "/admin/models", label: "BYOK models", hint: "New models, recommendations and visibility", icon: "list" },
    ],
  },
  {
    /* Where ads come from, what waits for approval, who pays, and a safe test. */
    label: "Ads",
    items: [
      { href: "/admin/ad-networks", label: "Ad networks", hint: "Providers, API keys, on and off, per-view and per-click pay", icon: "target" },
      { href: "/admin/safety", label: "Ad safety", hint: "Pause a network, review new advertisers, release held earnings", icon: "shield" },
      { href: "/admin/review", label: "Creatives", hint: "Ads waiting on a decision", tab: "creatives", icon: "doc", badge: (c) => c.creativesWaiting },
      { href: "/admin/money?tab=advertisers", label: "Advertisers", hint: "Funding, campaigns, delivery", tab: "advertisers", icon: "card" },
      { href: "/admin/money?tab=active", label: "Active ads", hint: "Campaigns live now, their cards, delivery, and what holds one back", tab: "active", icon: "list" },
      { href: "/admin/money?tab=behaviour", label: "Advertiser behaviour", hint: "Funnel, drop-off, checkouts, choices, why campaigns stop", tab: "behaviour", icon: "chart" },
      { href: "/admin/tools", label: "Test delivery", hint: "Show a test ad, no money moves", icon: "wrench" },
    ],
  },
  {
    label: "Money",
    items: [
      { href: "/admin/money", label: "Payouts", hint: "Withdrawals to review and pay", tab: "payouts", icon: "card", badge: (c) => c.withdrawalsPending },
      { href: "/admin/money?tab=review", label: "Earnings review", hint: "Accounts held for looking like ad farming", tab: "review", icon: "shield" },
      { href: "/admin/money?tab=countries", label: "Payout countries", hint: "Where payouts can go", tab: "countries", icon: "globe" },
    ],
  },
  {
    label: "Grow and publish",
    items: [
      { href: "/admin/growth", label: "Growth", hint: "Sources, partners, links, share loops and terms", tab: "overview", icon: "tag", wholePage: true },
      { href: "/admin/content", label: "Content", hint: "Blog and docs, releases, and notices in the editor", tab: "writing", icon: "doc", wholePage: true },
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
    return `/admin/money?tab=advertisers&${query}`;
  }
  // A uid, an address, or a name. People is also the right home for anything unrecognised:
  // almost every question that starts with a pasted string is a question about a person.
  return `/admin/people?${query}`;
}

const FOLD_KEY = "adcode.admin-rail-folded";
/** The phone dock's four destinations, by `href` in ADMIN_NAV. */
const DOCK = ["/admin", "/admin/people", "/admin/campaigns", "/admin/review?tab=feedback"];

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

  const loadCounts = useCallback(async () => {
    // The rail's badges draw from the last copy at once, then catch up (lib/adminCache.ts).
    const cached = readCached<{ counts: AdminOverviewView | null; status: unknown }>("rail");
    if (cached !== null) {
      if (cached.value.counts !== null) setCounts(cached.value.counts);
      if (cached.value.status != null) setHealth(parseStatusView(cached.value.status)?.overall ?? null);
    }
    const [found, status] = await Promise.all([
      apiFetch<AdminOverviewView>({ path: "/admin/overview", token: await token() }),
      apiFetch<unknown>({ path: "/status", token: await token() }),
    ]);
    if (found.ok) setCounts(found.value);
    if (status.ok) setHealth(parseStatusView(status.value)?.overall ?? null);
    if (found.ok || status.ok) writeCached("rail", { counts: found.ok ? found.value : cached?.value.counts ?? null, status: status.ok ? status.value : cached?.value.status ?? null }, Date.now());
  }, [token]);

  useEffect(() => {
    if (admitted) void loadCounts();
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
      {/* The public status, one glance from every page - the thing an outage needs first. */}
      <Link href="/admin/status" className="admin-rail-status" data-state={health?.state ?? "unknown"} title={health?.title ?? "Status unknown"}>
        <i aria-hidden="true" />
        <span>{health === null ? "Status unknown" : health.state === "operational" ? "All systems operational" : health.title}</span>
      </Link>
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
