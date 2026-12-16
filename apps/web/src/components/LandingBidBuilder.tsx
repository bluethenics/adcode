"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { LogoDrop } from "./LogoDrop";
import { SignInCard } from "./SignInCard";
import { TagPicker } from "./TagPicker";
import {
  apiFetch,
  MESSAGES,
  type AdvertiserView,
  type CampaignView,
  type CheckoutView,
  type CreativeView,
} from "@/lib/api";
import { signupRefBody } from "@/lib/invite";
import { billingCountryCode, BILLING_COUNTRY_HINT } from "@/lib/billingCountry";
import { FLOOR } from "@/lib/advertisers";
import { campaignNumbers, formatUsdMicros } from "@/lib/campaignPricing";
import { AdPreviewMark } from "./AdPreviewMark";
import { trackWebsiteEvent, trackWebsiteEventOnce } from "@/lib/websiteAnalytics";
import { Icon } from "@/components/Icon";
import { ArrowRight } from "lucide";

const DEFAULT_LOGO =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

export function LandingBidBuilder({ preset }: { preset?: { blocks: string; change: (value: string) => void } }) {
  const { user, token, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [headline, setHeadline] = useState("");
  const [clickUrl, setClickUrl] = useState("");
  const [company, setCompany] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [ownBlocks, setOwnBlocks] = useState("10");
  const blocks = preset?.blocks ?? ownBlocks;
  const setBlocks = preset?.change ?? setOwnBlocks;
  const [country, setCountry] = useState("");
  const [audience, setAudience] = useState<"everywhere" | "selected">("everywhere");
  const [tags, setTags] = useState<string[]>([]);
  const [showAuth, setShowAuth] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preparedCampaignId, setPreparedCampaignId] = useState<string | null>(null);
  const authPanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showAuth || user !== null) return;
    authPanel.current?.focus();
    authPanel.current?.scrollIntoView({ block: "nearest" });
  }, [showAuth, user]);

  // Once per visit, not once per mounted form: a visit that resumes after half an hour, or
  // consent given halfway down the form, records the entry again, so a campaign created
  // afterwards always has its entry in the same session.
  const trackEntry = () => trackWebsiteEventOnce("landing-bid-entry", "advertise_click", "landing-form");

  const numbers = useMemo(() => campaignNumbers(FLOOR.block, blocks), [blocks]);

  useEffect(() => {
    if (email === "" && user?.email != null) setEmail(user.email);
  }, [email, user]);

  const validate = useCallback((): string | null => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Enter the email address for your receipt.";
    if (headline.trim().length < 3 || headline.trim().length > 60) return "Your ad line must be between 3 and 60 characters.";
    try {
      const destination = new URL(clickUrl.trim());
      if (destination.protocol !== "https:" || !destination.hostname.includes(".")) return "Use a complete https destination URL.";
    } catch {
      return "Use a complete https destination URL.";
    }
    if (!/^[A-Z]{2}$/.test(billingCountryCode(country))) return BILLING_COUNTRY_HINT;
    if (numbers === null) return `Choose one or more blocks of ${FLOOR.views} verified views (${FLOOR.block} each).`;
    if (audience === "selected" && tags.length === 0) return "Select at least one developer context, or choose everyone.";
    return null;
  }, [audience, clickUrl, country, email, headline, numbers, tags.length]);

  const beginCheckout = useCallback(async () => {
    const validationError = validate();
    if (validationError !== null || numbers === null) {
      setError(validationError);
      return;
    }

    setBusy(true);
    setError(null);
    const authToken = await token();
    if (authToken === null) {
      setBusy(false);
      setShowAuth(true);
      return;
    }

    const brand = company.trim() || new URL(clickUrl.trim()).hostname.replace(/^www\./, "");
    let campaignId = preparedCampaignId;

    if (campaignId === null) {
      setStatus("Preparing your advertiser account…");
      const account = await apiFetch<AdvertiserView>({
        path: "/portal/advertiser",
        token: authToken,
        method: "POST",
        body: { name: brand, ...signupRefBody() },
      });
      if (!account.ok && account.error !== "already-advertiser") {
        setBusy(false);
        setStatus(null);
        setError(MESSAGES[account.error]);
        return;
      }
      if (account.ok) trackWebsiteEvent("advertiser_created");

      trackEntry();
      setStatus("Creating your campaign…");
      const campaign = await apiFetch<CampaignView>({
        path: "/portal/campaigns",
        token: authToken,
        method: "POST",
        body: {
          name: `${brand} · ${new Date().toLocaleDateString("en-US", { month: "short", year: "numeric" })}`,
          cpmMicros: numbers.cpmMicros.toString(),
          budgetMicros: numbers.budgetMicros.toString(),
          targetTags: audience === "selected" ? tags : [],
        },
      });
      if (!campaign.ok) {
        setBusy(false);
        setStatus(null);
        setError(MESSAGES[campaign.error]);
        return;
      }
      campaignId = campaign.value.campaignId;
      trackWebsiteEvent("campaign_created");

      setStatus("Submitting your ad for review…");
      const creative = await apiFetch<CreativeView>({
        path: "/portal/creatives",
        token: authToken,
        method: "POST",
        body: {
          campaignId,
          advertiser: brand,
          headline: headline.trim(),
          body: null,
          clickUrl: clickUrl.trim(),
          logoLight: logo ?? DEFAULT_LOGO,
          logoDark: logo ?? DEFAULT_LOGO,
        },
      });
      if (!creative.ok) {
        setBusy(false);
        setStatus(null);
        setError(`${MESSAGES[creative.error]} The campaign is saved in your advertiser page.`);
        return;
      }
      setPreparedCampaignId(campaignId);
    }

    setStatus("Opening secure Dodo checkout…");
    const checkout = await apiFetch<CheckoutView>({
      path: "/portal/checkout",
      token: authToken,
      method: "POST",
      body: {
        amountMicros: numbers.budgetMicros.toString(),
        billingCountry: billingCountryCode(country),
        email: email.trim(),
      },
    });
    if (!checkout.ok) {
      setBusy(false);
      setStatus(null);
      setError(`${MESSAGES[checkout.error]} Your campaign is saved; you can fund it from the advertiser page.`);
      return;
    }
    window.location.assign(checkout.value.checkoutUrl);
  }, [audience, clickUrl, company, country, email, headline, logo, numbers, preparedCampaignId, tags, token, validate]);

  useEffect(() => {
    if (showAuth && user !== null && !loading && !busy) {
      setShowAuth(false);
      void beginCheckout();
    }
  }, [beginCheckout, busy, loading, showAuth, user]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    trackEntry();
    const validationError = validate();
    if (validationError !== null) {
      setError(validationError);
      return;
    }
    if (user === null) {
      setShowAuth(true);
      return;
    }
    void beginCheckout();
  };

  return (
    <div className="landing-bid-shell">
      <form className="landing-bid-form" onSubmit={submit} onFocusCapture={trackEntry} noValidate>
        <div className="bid-form-head">
          <div><span className="market-kicker">Create an ad</span><h2>Launch in one screen.</h2></div>
          <p>Flat rate of {FLOOR.block} per {FLOOR.views} verified views. Every advertiser gets equal priority.</p>
        </div>

        {error !== null && <div className="bid-notice" data-tone="error" role="alert">{error}</div>}

        <div className="bid-fields">
          <label className="bid-field bid-field-wide"><span>Email <b>required</b></span><input type="email" autoComplete="email" placeholder="you@company.com" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="bid-field bid-field-wide"><span>Ad line <b>{headline.length} / 60</b></span><input maxLength={60} placeholder="Build, ship, and debug faster." value={headline} onChange={(event) => setHeadline(event.target.value)} /></label>
          <label className="bid-field bid-field-wide"><span>Destination URL</span><input type="url" placeholder="https://company.com/developers" value={clickUrl} onChange={(event) => setClickUrl(event.target.value)} /></label>
          <label className="bid-field"><span>Company <b>optional</b></span><input maxLength={40} placeholder="Acme" value={company} onChange={(event) => setCompany(event.target.value)} /></label>
          <label className="bid-field"><span>Billing country code (GB for the UK)</span><input maxLength={2} placeholder="US" value={country} onChange={(event) => setCountry(event.target.value.toUpperCase())} /></label>
        </div>

        <LogoDrop label="Brand icon (optional)" hint="PNG, JPEG, or WebP. Square works best." value={logo} onChange={setLogo} />

        <div className="bid-price-grid">
          <div className="bid-field"><span>Flat price per block</span><div className="bid-money-input"><strong>{FLOOR.block}</strong></div><small>One block = {FLOOR.views} verified views · Equal priority</small></div>
          <label className="bid-field"><span>Number of blocks</span><input inputMode="numeric" value={blocks} onChange={(event) => setBlocks(event.target.value)} /><small>{numbers?.impressions.toLocaleString("en-US") ?? "—"} verified impressions</small></label>
        </div>

        <fieldset className="bid-audience"><legend>Audience</legend><label data-selected={audience === "everywhere"}><input type="radio" name="audience" checked={audience === "everywhere"} onChange={() => setAudience("everywhere")} />All eligible users</label><label data-selected={audience === "selected"}><input type="radio" name="audience" checked={audience === "selected"} onChange={() => setAudience("selected")} />Matching projects</label></fieldset>
        {audience === "selected" && <div className="bid-tags"><TagPicker selected={tags} onChange={setTags} /></div>}

        <div className="bid-preview-wrap">
          <div className="bid-preview-copy"><span>Live preview</span><small>What a developer sees</small></div>
          <div className="bid-preview"><AdPreviewMark logo={logo} company={company} /><span><b>{company.trim() || "Your company"}</b>{headline.trim() || "Your ad line appears here."}</span><em>Sponsored</em></div>
        </div>

        <div className="bid-total"><span><small>Total budget</small><strong>{numbers === null ? "—" : formatUsdMicros(numbers.budgetMicros)}</strong></span><p>All active advertisers rotate equally. Your creative is reviewed before it can run.</p></div>
        <button className="bid-checkout" type="submit" disabled={busy || loading} aria-busy={busy || loading}>{busy ? (status ?? "Preparing…") : loading ? "Loading account…" : user === null ? "Sign in to continue" : "Continue to secure checkout"}<Icon node={ArrowRight} /></button>
        {user === null && <p className="bid-provider">Sign in first, then review your payment at checkout. Your form stays filled in.</p>}
        <p className="bid-provider">Checkout by Dodo Payments · Credits are added only after a signed payment confirmation.</p>
      </form>

      {showAuth && user === null && <div className="bid-auth" ref={authPanel} tabIndex={-1} role="region" aria-label="Sign in to continue your campaign"><p className="bid-provider">Your campaign details are ready. Sign in below to continue to checkout.</p><SignInCard heading="Sign in to save this campaign" /></div>}
    </div>
  );
}
