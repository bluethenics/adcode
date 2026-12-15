"use client";
import { Icon } from "@/components/Icon";
import { ArrowUpRight, Menu, X } from "lucide";

import Link from "@/components/IntentLink";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { signOutNow } from "@/lib/firebase";
import { Mark } from "./Mark";
import { useAuth } from "./AuthProvider";
import { ThemePicker } from "./ThemeProvider";
import { TEAM, WEB_VERSION_URL } from "@/lib/site";

export function Nav() {
  const pathname = usePathname();
  const { user, loading, isAdmin, adminError } = useAuth();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        setOpen(false);
        menu.current?.querySelector("button")?.focus();
      }
    };
    const onDown = (event: MouseEvent): void => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  const signOut = async (): Promise<void> => {
    setLeaving(true);
    try {
      await signOutNow();
    } finally {
      setLeaving(false);
    }
  };

  /*
   * Keep the door visible when the answer is unknown.
   *
   * An administrator whose `/v1/me` check failed is still an administrator. Hiding the
   * link on `isAdmin: false` left her with no route back to the gate that offers the
   * retry - the exact outage that showed the false "Not an admin account" screen.
   * During an outage a signed-in non-admin sees the link too, lands on the same honest
   * retry, and is refused once the server can answer again.
   */
  const adminLink =
    isAdmin || (user !== null && adminError !== null) ? (
      <Link
        href="/admin"
        className="glass-nav-link"
        title={isAdmin ? "Admin panel" : "Admin access couldn't be verified yet"}
      >
        Admin
      </Link>
    ) : null;

  const authControl =
    !loading &&
    (user === null ? (
      <Link href="/dashboard" className="glass-auth-control">
        Sign in
      </Link>
    ) : (
      <button type="button" className="glass-auth-control" disabled={leaving} onClick={() => void signOut()}>
        {leaving ? "Signing out…" : "Log out"}
      </button>
    ));

  const pages = [
    ["/product", "Product"],
    ["/pricing", "Pricing"],
    ["/docs", "Guides"],
    ["/versions", "Versions"],
    ["/about", "About"],
  ] as const;
  const links = pages.map(([href, label]) => (
    <Link
      key={href}
      href={href}
      aria-current={pathname === href || pathname.startsWith(href + "/") ? "page" : undefined}
    >
      {label}
    </Link>
  ));
  return (
    <header className="marketplace-nav ac-nav">
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <div className="ac-bar">
        <Link className="ac-wordmark" href="/" aria-label="ADCode home">
          <Mark size={34} />
          ADCode
        </Link>
        <nav aria-label="Main navigation">{links}</nav>
        <div className="ac-actions">
          <Link href="/advertisers" aria-current={pathname.startsWith("/advertisers") ? "page" : undefined}>
            Advertise <Icon node={ArrowUpRight} />
          </Link>
          <ThemePicker />
          <div
            ref={menu}
            className="ac-more"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
            }}
          >
            <button
              type="button"
              aria-label="More navigation"
              aria-controls={open ? "ac-links" : undefined}
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <Icon node={open ? X : Menu} size={20} />
            </button>
            {open && (
              <nav
                id="ac-links"
                aria-label="More"
                onClick={(event) => {
                  if ((event.target as Element).closest("a")) setOpen(false);
                }}
              >
                <div className="ac-small-links">{links}</div>
                <a href={WEB_VERSION_URL}>
                  Open in browser <Icon node={ArrowUpRight} />
                </a>
                <Link href="/versions">Download ADCode</Link>
                <Link href="/online-ai-code-editor">Browser editor guide</Link>
                <Link href="/docs/whats-new-3-1">What’s new in 3.1</Link>
                <Link href="/faq">Frequently asked questions</Link>
                <Link href="/ai-models">AI models</Link>
                <Link href="/compare">Compare</Link>
                <Link href="/docs/design-with-an-agent">Design with AI</Link>
                <Link href="/support">Support</Link>
                <Link href="/status">Status</Link>
                <a href={TEAM.bookingUrl} target="_blank" rel="noopener noreferrer">
                  Talk to the team <Icon node={ArrowUpRight} />
                </a>
                <hr />
                <Link href="/portal">Advertiser workspace</Link>
                {user && <Link href="/dashboard">Dashboard</Link>}
                {adminLink}
                {authControl}
              </nav>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
