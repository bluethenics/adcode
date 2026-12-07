"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Coins, Globe, History, Layers, MapPin, PencilLine, Plus, RotateCcw, TrendingUp, Users, X } from "lucide";
import { useAuth } from "@/components/AuthProvider";
import { Icon } from "@/components/Icon";
import { LogoDrop, imageToSquarePng } from "@/components/LogoDrop";
import { SiteScan, useSiteScan, type FilledField } from "@/components/advertisers/portal/SiteScan";
import { suggestHeadline, type SiteInfo } from "@/lib/siteInfo";
import { SignInCard } from "@/components/SignInCard";
import { CardPreviewPanel } from "@/components/advertisers/PlacementPreview";
import { TagPicker } from "@/components/TagPicker";
import { ClearingPrice } from "@/components/advertisers/ClearingPrice";
import { MatchOffer } from "@/components/advertisers/MatchOffer";
import { useNetworkStats } from "@/components/advertisers/NetworkStats";
import { AdPreviews } from "@/components/advertisers/portal/AdPreviews";
import { LiveReach } from "@/components/advertisers/portal/LiveReach";
import { RegionPicker, regionSummary } from "@/components/advertisers/portal/RegionPicker";
import { usePortal } from "@/components/advertisers/portal/PortalShell";
import { dollarsToMicros, money } from "@/components/money";
import { apiFetch, MESSAGES, type AdvertiserView, type CampaignView, type CreativeView } from "@/lib/api";
import { signupRefBody } from "@/lib/invite";
import { previewNetworkStats } from "@/lib/portalPreview";
import { compact, defaultCampaignName, domainOf, estimateReach, isHttpsUrl, range } from "@/lib/portalModel";
import { fetchDemand, type DemandView } from "@/lib/demand";
import { ECONOMICS, cpmMicrosToBlockMicros } from "@/lib/site";
import { trackWebsiteEvent } from "@/lib/websiteAnalytics";
// Shared with the advertiser page, which seeds this draft from what a visitor picked there.
import { DRAFT_KEY, DRAFT_SET_ASIDE_KEY } from "@/lib/campaignDraft";

/**
 * New campaign, as four short steps: who sees it, the ad, the budget, then a review.
 *
 * The API needs three writes (advertiser, campaign, cards), and they all happen on the
 * last step, from one button. Until then nothing is saved anywhere but this tab, so
 * someone who is not signed in can build the whole campaign first and sign in only to
 * launch it. The draft survives a reload and the round trip through sign-in.
 */

const LIMITS = { brand: 40, headline: 80, body: 160 } as const;
const MAX_ADS = 3;
const FLOOR = Number(ECONOMICS.floorBlockMicros) / 1_000_000;
const BUDGETS = ["25", "100", "250", "500"] as const;

type Step = 1 | 2 | 3 | 4;
type Audience = "everyone" | "stack";
type Where = "world" | "regions";

interface AdDraft {
  headline: string;
  body: string;
}

interface Draft {
  step: Step;
  audience: Audience | null;
  tags: string[];
  where: Where;
  /** ISO country codes; sent as `geo:XX` target tags. */
  regions: string[];
  url: string;
  brand: string;
  logo: string | null;
  darkLogo: string | null;
  ads: AdDraft[];
  budget: string;
  bid: string;
  name: string;
  /** The question on screen, so a reload or the trip through sign-in comes back to it. */
  question: Question | null;
}

const EMPTY: Draft = {
  step: 1,
  audience: null,
  tags: [],
  where: "world",
  regions: [],
  url: "",
  brand: "",
  logo: null,
  darkLogo: null,
  ads: [{ headline: "", body: "" }],
  budget: "100",
  bid: FLOOR.toFixed(2),
  name: "",
  question: null,
};

const STEPS: readonly { step: Step; label: string }[] = [
  { step: 1, label: "Audience" },
  { step: 2, label: "Your ad" },
  { step: 3, label: "Budget" },
  { step: 4, label: "Review" },
];

function readDraft(): Draft {
  try {
    return parseDraft(sessionStorage.getItem(DRAFT_KEY));
  } catch {
    return EMPTY;
  }
}

/** A saved draft, checked: too many ads trimmed, and a question from another step replaced. */
function parseDraft(saved: string | null): Draft {
  try {
    if (saved === null) return EMPTY;
    const parsed = JSON.parse(saved) as Partial<Draft>;
    const ads = Array.isArray(parsed.ads) && parsed.ads.length > 0 ? parsed.ads.slice(0, MAX_ADS) : EMPTY.ads;
    const draft: Draft = { ...EMPTY, ...parsed, ads };
    // A question from another step (the advertiser page moves the step on) is not kept.
    const kept = draft.question !== null && quizQuestions(draft, draft.step).includes(draft.question);
    return { ...draft, question: kept ? draft.question : entryQuestion(draft, draft.step) };
  } catch {
    return EMPTY;
  }
}

function writeDraft(draft: Draft | null): void {
  try {
    if (draft === null) sessionStorage.removeItem(DRAFT_KEY);
    else sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // A full or blocked storage only costs the draft on reload; the form still works.
  }
}

/** Whether the saved draft was written by the builder itself, rather than seeded by another page. */
function savedByBuilder(): boolean {
  try {
    const parsed: unknown = JSON.parse(sessionStorage.getItem(DRAFT_KEY) ?? "null");
    return typeof parsed === "object" && parsed !== null && "question" in parsed;
  } catch {
    return false;
  }
}

/** Whether a draft holds anything somebody would mind losing. */
function hasAnswers(draft: Draft): boolean {
  return draft.audience !== null || draft.url.trim() !== "" || draft.brand.trim() !== "" || draft.logo !== null || draft.ads.some((ad) => ad.headline.trim() !== "");
}

/** An address as typed, with https:// added when it was left off. */
function withScheme(url: string): string {
  const typed = url.trim();
  return typed.length > 0 && !/^[a-z]+:\/\//i.test(typed) ? `https://${typed}` : typed;
}

/** "typescript, react and 3 more": a review line for the stack chosen. */
function stackSummary(tags: readonly string[]): string {
  const names = tags.map((tag) => tag.slice(tag.indexOf(":") + 1));
  return names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
}

/*
 * The builder is a questionnaire: one question on screen at a time, grouped under the four
 * steps of the stepper. Questions with a fixed set of answers are multiple choice and move
 * on by themselves; the rest (a list to pick from, an address, a name, a logo, the message)
 * wait for Next. Which questions are asked depends on the answers so far.
 */
export type Question = "audience" | "tags" | "where" | "regions" | "url" | "brand" | "logo" | "message" | "budget" | "bid";

type QuizDraft = Pick<Draft, "audience" | "tags" | "where" | "regions" | "url" | "brand" | "logo" | "ads" | "budget" | "bid">;

/** The questions of one step, in order, for the answers given so far. Step 4 (review) asks none. */
export function quizQuestions(draft: Pick<Draft, "audience" | "where">, step: Step = 1): Question[] {
  if (step === 1) {
    return [
      "audience",
      ...(draft.audience === "stack" ? (["tags"] as const) : []),
      "where",
      ...(draft.where === "regions" ? (["regions"] as const) : []),
    ];
  }
  if (step === 2) return ["url", "brand", "logo", "message"];
  if (step === 3) return ["budget", "bid"];
  return [];
}

/** The step a question belongs to. */
export function stepOf(question: Question): Step {
  if (question === "audience" || question === "tags" || question === "where" || question === "regions") return 1;
  if (question === "budget" || question === "bid") return 3;
  return 2;
}

/** What stops one question from moving on, in words, or null when it can. */
export function quizProblem(draft: QuizDraft, question: Question): string | null {
  switch (question) {
    case "audience":
      return draft.audience === null ? "Choose who should see your ad." : null;
    case "tags":
      return draft.tags.length === 0 ? "Pick at least one language, framework, tool or platform." : null;
    case "where":
      return null; // Worldwide is the default, so this always has an answer.
    case "regions":
      return draft.regions.length === 0 ? "Pick at least one country or region, or go back and choose worldwide." : null;
    case "url":
      return isHttpsUrl(draft.url) ? null : "Enter the full https address people should land on.";
    case "brand":
      return draft.brand.trim().length === 0 ? "Add the brand name developers will see on the card." : null;
    case "logo":
      return draft.logo === null ? "Add a logo. The card has a space for it and looks broken without one." : null;
    case "message": {
      const short = draft.ads.findIndex((ad) => ad.headline.trim().length < 3);
      if (short === -1) return null;
      return draft.ads.length === 1 ? "Write your message, at least three characters." : `Ad ${short + 1} needs a message, at least three characters.`;
    }
    case "budget": {
      const budget = dollarsToMicros(draft.budget);
      if (budget === null || BigInt(budget) < 1_000_000n) return "The smallest budget is $1.";
      if (BigInt(budget) > 100_000_000_000n) return "The largest budget one campaign can carry is $100,000.";
      return null;
    }
    case "bid": {
      const bid = dollarsToMicros(draft.bid);
      if (bid === null || BigInt(bid) < ECONOMICS.floorBlockMicros) return `The lowest bid is $${FLOOR.toFixed(2)} per 500 views.`;
      if (BigInt(bid) > 50_000_000n) return "The highest bid is $50 per 500 views.";
      return null;
    }
  }
}

/** The first question of a step still waiting for an answer, or null when the step is complete. */
export function openQuestion(draft: QuizDraft, step: Step): Question | null {
  return quizQuestions(draft, step).find((question) => quizProblem(draft, question) !== null) ?? null;
}

/** What stops each step from continuing, in words, or null when it can. */
function problem(draft: Draft, step: Step): string | null {
  const open = openQuestion(draft, step);
  return open === null ? null : quizProblem(draft, open);
}

/** Whether every step before the review has its answers. */
function complete(draft: Draft): boolean {
  return ([1, 2, 3] as Step[]).every((step) => problem(draft, step) === null);
}

/** The first question still waiting for an answer, across the steps, or null. */
function firstOpen(draft: Draft): { step: Step; question: Question } | null {
  for (const step of [1, 2, 3] as Step[]) {
    const question = openQuestion(draft, step);
    if (question !== null) return { step, question };
  }
  return null;
}

/** Where a step opens: its first unanswered question, or its first question when all are answered. */
function entryQuestion(draft: Draft, step: Step): Question | null {
  return openQuestion(draft, step) ?? quizQuestions(draft, step)[0] ?? null;
}

/** One answer to a multiple-choice question: a large radio that shows its tick, then moves on. */
function QuizChoice({ checked, icon, title, body, onPick }: { checked: boolean; icon: Parameters<typeof Icon>[0]["node"]; title: string; body: string; onPick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={checked} className="ap-choice" onClick={onPick}>
      <span className="ap-choice-icon"><Icon node={icon} /></span>
      <span className="ap-choice-text"><strong>{title}</strong><span>{body}</span></span>
      <span className="ap-choice-go" aria-hidden="true"><Icon node={checked ? Check : ArrowRight} /></span>
    </button>
  );
}

/** "Question 2 of 4", with a bar per question. */
function QuizProgress({ at, count }: { at: number; count: number }) {
  return (
    <div className="ap-quiz-progress">
      <span>Question {at + 1} of {count}</span>
      <ol aria-hidden="true">
        {Array.from({ length: count }, (_, index) => <li key={index} data-state={index < at ? "done" : index === at ? "current" : "todo"} />)}
      </ol>
    </div>
  );
}

export function CampaignBuilder() {
  const portal = usePortal();
  const auth = useAuth();
  const router = useRouter();
  const live = useNetworkStats(null);
  const [previewStats, setPreviewStats] = useState<ReturnType<typeof previewNetworkStats>>(null);
  useEffect(() => setPreviewStats(previewNetworkStats()), []);
  const stats = live.stats ?? previewStats;
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [restored, setRestored] = useState(false);
  const [shownError, setShownError] = useState<string | null>(null);
  const [editing, setEditing] = useState(0);
  const [launching, setLaunching] = useState<string | null>(null);
  const [launchError, setLaunchError] = useState<string | null>(null);
  const [needSignIn, setNeedSignIn] = useState(false);
  /* Set by Change on the review: the next complete answer goes straight back to it. */
  const [toReview, setToReview] = useState(false);
  /* A line at the top about the draft: kept from an earlier visit, copied from a campaign, or just cleared. */
  const [notice, setNotice] = useState<"resumed" | "copied" | "cleared" | null>(null);
  const discarded = useRef<Draft | null>(null);
  const noticeAction = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const advance = useRef<ReturnType<typeof setTimeout> | null>(null);
  // "Another amount" and "Set my own maximum" open a field instead of answering.
  const [budgetOwnPicked, setBudgetOwn] = useState(false);
  const [bidOwnPicked, setBidOwn] = useState(false);
  useEffect(() => () => { if (advance.current !== null) clearTimeout(advance.current); }, []);

  useEffect(() => {
    const resumed = savedByBuilder();
    const saved = readDraft();
    setDraft(saved);
    setRestored(true);
    const params = new URLSearchParams(globalThis.location.search);
    if (params.get("from") === "campaign") {
      // The draft this one replaced, if it held anything, stays one click away.
      try {
        const aside = sessionStorage.getItem(DRAFT_SET_ASIDE_KEY);
        sessionStorage.removeItem(DRAFT_SET_ASIDE_KEY);
        const earlier = parseDraft(aside);
        discarded.current = aside !== null && hasAnswers(earlier) ? earlier : null;
      } catch {
        discarded.current = null;
      }
      setNotice("copied");
      params.delete("from");
      const rest = params.toString();
      globalThis.history.replaceState(globalThis.history.state, "", `${globalThis.location.pathname}${rest === "" ? "" : `?${rest}`}`);
    } else if (resumed && hasAnswers(saved)) setNotice("resumed");
  }, []);
  useEffect(() => {
    if (restored) writeDraft(draft);
  }, [draft, restored]);
  // Start over removes the button that was pressed: keep focus on the way back, Undo.
  useEffect(() => {
    if (notice === "cleared") noticeAction.current?.focus({ preventScroll: true });
  }, [notice]);

  const update = useCallback((patch: Partial<Draft>) => {
    setShownError(null);
    setDraft((current) => ({ ...current, ...patch }));
  }, []);

  /*
   * The advertiser's site fills what it can: the brand (unless they typed their own), the
   * logo (unless they added one) and a first message (unless they wrote one). What was
   * filled is remembered, so Undo takes back exactly that and nothing typed since.
   */
  const draftNow = useRef(draft);
  draftNow.current = draft;
  const filledBySite = useRef<{ brand?: [before: string, after: string]; logo?: string; headline?: string }>({});
  const fillFromSite = useCallback(async (info: SiteInfo): Promise<FilledField[]> => {
    const current = draftNow.current;
    const filled: FilledField[] = [];
    const record: typeof filledBySite.current = {};
    const guessed = titleFromDomain(domainOf(current.url));
    if (info.brand !== null && (current.brand.trim() === "" || current.brand === guessed)) {
      const brand = info.brand.slice(0, LIMITS.brand);
      if (brand !== current.brand) { record.brand = [current.brand, brand]; filled.push("brand"); }
    }
    if (info.logo !== null && current.logo === null) {
      try {
        record.logo = await imageToSquarePng(info.logo.dataUrl);
        filled.push("logo");
      } catch {
        // A logo the browser will not draw: the drop zone is right below.
      }
    }
    const headline = suggestHeadline(info.description, LIMITS.headline);
    if (headline !== null && (current.ads[0]?.headline.trim() ?? "x") === "") {
      record.headline = headline;
      filled.push("message");
    }
    filledBySite.current = record;
    if (filled.length > 0) {
      setShownError(null);
      setDraft((latest) => {
        const next = { ...latest };
        if (record.brand !== undefined) next.brand = record.brand[1];
        if (record.logo !== undefined && latest.logo === null) next.logo = record.logo;
        const lead = latest.ads[0];
        if (record.headline !== undefined && lead !== undefined && lead.headline.trim() === "") next.ads = [{ ...lead, headline: record.headline }, ...latest.ads.slice(1)];
        return next;
      });
    }
    return filled;
  }, []);
  const site = useSiteScan(fillFromSite);
  const { dismiss: dismissSite } = site;
  const undoSite = useCallback(() => {
    const record = filledBySite.current;
    setDraft((latest) => {
      const next = { ...latest };
      if (record.brand !== undefined && latest.brand === record.brand[1]) next.brand = record.brand[0];
      if (record.logo !== undefined && latest.logo === record.logo) next.logo = null;
      const lead = latest.ads[0];
      if (record.headline !== undefined && lead !== undefined && lead.headline === record.headline) next.ads = [{ ...lead, headline: "" }, ...latest.ads.slice(1)];
      return next;
    });
    filledBySite.current = {};
    dismissSite();
  }, [dismissSite]);

  /** Shows a step at `question`, or where that step opens: its first unanswered question. */
  const go = useCallback((step: Step, question?: Question) => {
    if (advance.current !== null) clearTimeout(advance.current);
    advance.current = null;
    setShownError(null);
    // Moving on clears the line at the top, except an offer to go back to a set-aside campaign.
    setNotice((current) => (current === "copied" && discarded.current !== null ? current : null));
    if (step === 4) setToReview(false);
    setDraft((current) => ({ ...current, step, question: question ?? entryQuestion(current, step) }));
    // Each question is a new screen: start it at the top, with focus on its heading.
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      globalThis.scrollTo({ top: 0, behavior: "smooth" });
    });
  }, []);

  /**
   * Settles the address: adds https:// when it was left off, guesses a brand from the domain
   * when there is none yet, and starts reading the site. Answers the settled address.
   */
  const settleUrl = (): string => {
    const current = draftNow.current;
    const fixed = withScheme(current.url);
    const brand = current.brand.trim() === "" && isHttpsUrl(fixed) ? titleFromDomain(domainOf(fixed)) : current.brand;
    if (fixed !== current.url || brand !== current.brand) update({ url: fixed, brand });
    if (isHttpsUrl(fixed)) void site.scan(fixed);
    return fixed;
  };

  /** Steps already passed can be revisited from the stepper; later ones cannot be skipped to. */
  const reachable = (step: Step) => step < draft.step || ([1, 2, 3] as Step[]).slice(0, step - 1).every((s) => problem(draft, s) === null);

  const budgetMicros = dollarsToMicros(draft.budget);
  const bidMicros = dollarsToMicros(draft.bid);
  const yours = useMemo(() => {
    const views = portal.campaigns.reduce((sum, c) => sum + c.impressions, 0);
    const clicks = portal.campaigns.reduce((sum, c) => sum + c.clicks, 0);
    return { views, clicks };
  }, [portal.campaigns]);
  const estimate = budgetMicros === null || bidMicros === null || problem(draft, 3) !== null
    ? null
    : estimateReach(BigInt(budgetMicros), BigInt(bidMicros), { yours, network: stats });

  const previewAds = draft.ads.map((ad) => ({ brand: draft.brand, headline: ad.headline, body: ad.body, logo: draft.logo, darkLogo: draft.darkLogo }));
  const signedIn = portal.status !== "signed-out" && portal.status !== "checking";

  const launch = useCallback(async () => {
    for (const step of [1, 2, 3] as Step[]) {
      const blocking = problem(draft, step);
      if (blocking !== null) {
        go(step);
        setShownError(blocking);
        return;
      }
    }
    const t = await portal.token();
    if (t === null) {
      setNeedSignIn(true);
      return;
    }
    setLaunchError(null);
    const brand = draft.brand.trim();

    if (portal.advertiser === null) {
      setLaunching("Creating your advertiser account");
      const account = await apiFetch<AdvertiserView>({ path: "/portal/advertiser", token: t, method: "POST", body: { name: brand, ...signupRefBody() } });
      // Already having one is normal (a second campaign, or a stale report): carry on.
      if (!account.ok && account.error !== "already-advertiser") {
        setLaunching(null);
        setLaunchError(MESSAGES[account.error]);
        return;
      }
      if (account.ok) trackWebsiteEvent("advertiser_created");
    }

    setLaunching("Creating the campaign");
    const bidBlock = BigInt(dollarsToMicros(draft.bid) ?? "0");
    const campaign = await apiFetch<CampaignView>({
      path: "/portal/campaigns",
      token: t,
      method: "POST",
      body: {
        name: draft.name.trim().length > 0 ? draft.name.trim() : defaultCampaignName(brand),
        cpmMicros: (bidBlock * 2n).toString(),
        budgetMicros: dollarsToMicros(draft.budget),
        targetTags: [...(draft.audience === "stack" ? draft.tags : []), ...(draft.where === "regions" ? draft.regions.map((code) => `geo:${code}`) : [])],
      },
    });
    if (!campaign.ok) {
      setLaunching(null);
      setLaunchError(MESSAGES[campaign.error]);
      return;
    }
    trackWebsiteEvent("campaign_created");

    const id = campaign.value.campaignId;
    let published = 0;
    for (const [index, ad] of draft.ads.entries()) {
      setLaunching(draft.ads.length === 1 ? "Publishing your ad" : `Publishing ad ${index + 1} of ${draft.ads.length}`);
      const card = await apiFetch<CreativeView>({
        path: "/portal/creatives",
        token: t,
        method: "POST",
        body: {
          campaignId: id,
          advertiser: brand,
          headline: ad.headline.trim(),
          body: ad.body.trim().length === 0 ? null : ad.body.trim(),
          clickUrl: draft.url.trim(),
          logoLight: draft.logo,
          // One upload covers both themes unless a second is given.
          logoDark: draft.darkLogo ?? draft.logo,
        },
      });
      if (card.ok) published++;
    }

    writeDraft(null);
    await portal.reload();
    // The campaign exists either way; its page is where a missing ad is added again.
    router.push(`/portal/campaigns/${encodeURIComponent(id)}?created=${published === draft.ads.length ? "1" : "partial"}`);
  }, [draft, go, portal, router]);

  // Signing in from the review step carries straight on to the launch.
  useEffect(() => {
    if (needSignIn && auth.user !== null && launching === null) {
      setNeedSignIn(false);
      void launch();
    }
  }, [auth.user, launch, launching, needSignIn]);

  /*
   * One question on screen at a time. A multiple-choice answer moves on by itself; anything
   * typed, uploaded or picked from a list waits for Next. The questions that follow depend on
   * the answers, so step 1 can ask from 2 to 4.
   */
  const question: Question | null = draft.step === 4 ? null : draft.question ?? entryQuestion(draft, draft.step);
  const questions = quizQuestions(draft, draft.step);
  const questionAt = question === null ? 0 : Math.max(0, questions.indexOf(question));
  /** Where Next leads from `from`, for these answers: the next question, or the next step. */
  const onwards = (from: Question, answers: Draft) => {
    /*
     * After Change on the review, a complete campaign goes straight back to it. A change that
     * opens a new question (a stack audience needs its stack) asks that question first.
     */
    if (toReview) {
      const open = firstOpen(answers);
      if (open === null) go(4);
      else go(open.step, open.question);
      return;
    }
    const list = quizQuestions(answers, stepOf(from));
    const following = list[list.indexOf(from) + 1];
    if (following !== undefined) go(stepOf(from), following);
    else go((stepOf(from) + 1) as Step);
  };
  const forward = () => {
    if (question === null) return;
    // An address typed without https:// is fixed before it is judged.
    const answers = question === "url" ? { ...draft, url: settleUrl() } : draft;
    const blocking = quizProblem(answers, question);
    if (blocking !== null) {
      setShownError(blocking);
      return;
    }
    onwards(question, answers);
  };
  const backward = (): (() => void) | undefined => {
    if (question === null) return undefined;
    if (questionAt > 0) return () => go(draft.step, questions[questionAt - 1]);
    if (draft.step === 1) return undefined;
    const before = (draft.step - 1) as Step;
    return () => go(before, quizQuestions(draft, before).at(-1));
  };
  /** A multiple-choice answer: record it, let the tick land, then move on if it is complete. */
  const answer = (patch: Partial<Draft>) => {
    update(patch);
    const answered = { ...draftNow.current, ...patch };
    const from = question;
    if (from === null) return;
    if (advance.current !== null) clearTimeout(advance.current);
    // Long enough to see the tick land on the choice, short enough to feel like one motion.
    advance.current = setTimeout(() => {
      advance.current = null;
      if (quizProblem(answered, from) === null) onwards(from, answered);
    }, 280);
  };
  const demand = useDemand();
  /** What slots clear at now, in dollars per 500 views, when that is above the floor. */
  const going = demand === null ? null : (() => {
    const cents = Math.ceil(Number(cpmMicrosToBlockMicros(BigInt(demand.clearingCpmMicros))) / 10_000);
    return cents / 100 > FLOOR ? cents / 100 : null;
  })();
  const budgetOwn = budgetOwnPicked || !(BUDGETS as readonly string[]).includes(draft.budget);
  const bidOwn = bidOwnPicked || !(Number(draft.bid) === FLOOR || (going !== null && Number(draft.bid) === going));
  /** One budget answer's reach at the bid chosen so far. */
  const viewsFor = (amount: string): string => {
    const micros = dollarsToMicros(amount);
    if (micros === null || bidMicros === null || quizProblem(draft, "bid") !== null) return "Choose your bid next.";
    const reach = estimateReach(BigInt(micros), BigInt(bidMicros), { yours, network: stats });
    return `About ${range(reach.viewsLow, reach.viewsHigh)} verified views.`;
  };
  const reviewNext = toReview && complete(question === "url" ? { ...draft, url: withScheme(draft.url) } : draft);
  const nextLabel = reviewNext ? "Back to review" : toReview ? "Next" : questionAt < questions.length - 1 ? "Next question" : draft.step === 1 ? "Continue to your ad" : draft.step === 2 ? "Continue to budget" : "Review campaign";

  /** Empties the builder, keeping what was there one Undo away. */
  const startOver = () => {
    if (advance.current !== null) clearTimeout(advance.current);
    advance.current = null;
    discarded.current = draftNow.current;
    filledBySite.current = {};
    dismissSite();
    setBudgetOwn(false);
    setBidOwn(false);
    setEditing(0);
    setToReview(false);
    setShownError(null);
    setLaunchError(null);
    setNeedSignIn(false);
    setDraft({ ...EMPTY, question: entryQuestion(EMPTY, 1) });
    setNotice("cleared");
    globalThis.scrollTo({ top: 0, behavior: "smooth" });
  };
  const undoStartOver = () => {
    if (discarded.current !== null) setDraft(discarded.current);
    discarded.current = null;
    setNotice(null);
  };
  /** Change on the review: open that question, and come back here once the campaign is complete again. */
  const change = (target: Question) => {
    setToReview(true);
    go(stepOf(target), target);
  };

  if (!restored) return <div className="ap-skeleton" aria-busy="true"><i className="ap-sk-title" /><i className="ap-sk-panel" /></div>;

  const step = draft.step;
  const ad = draft.ads[Math.min(editing, draft.ads.length - 1)] ?? { headline: "", body: "" };
  const setAd = (patch: Partial<AdDraft>) =>
    update({ ads: draft.ads.map((one, index) => (index === Math.min(editing, draft.ads.length - 1) ? { ...one, ...patch } : one)) });

  return (
    <div className="ap-builder" data-step={step}>
      {notice !== null && (
        <div className="ap-draft-note" role="status" data-kind={notice}>
          <Icon node={notice === "cleared" ? RotateCcw : History} />
          <p>
            {notice === "resumed" && "Picked up where you left off. Your answers were kept in this tab."}
            {notice === "copied" && (discarded.current === null
              ? "Started from your campaign: same audience and destination. Change anything before you launch."
              : "Started from your campaign: same audience and destination. The campaign you were building is set aside.")}
            {notice === "cleared" && "Started over with an empty campaign."}
          </p>
          <div className="ap-draft-note-actions">
            {notice === "cleared" ? (
              <button ref={noticeAction} type="button" className="ap-link" onClick={undoStartOver}>Undo</button>
            ) : notice === "copied" && discarded.current !== null ? (
              <button ref={noticeAction} type="button" className="ap-link" onClick={undoStartOver}>Go back to it</button>
            ) : (
              <button ref={noticeAction} type="button" className="ap-link" onClick={startOver} disabled={launching !== null}>Start over</button>
            )}
            <button type="button" className="ap-draft-note-close" aria-label="Dismiss" onClick={() => setNotice(null)}><Icon node={X} /></button>
          </div>
        </div>
      )}
      <ol className="ap-stepper" aria-label="Campaign steps">
        {STEPS.map((item) => {
          const done = item.step < step;
          const current = item.step === step;
          return (
            <li key={item.step} data-state={done ? "done" : current ? "current" : "todo"}>
              <button type="button" onClick={() => go(item.step)} disabled={current || !reachable(item.step) || launching !== null} aria-current={current ? "step" : undefined}>
                <span className="ap-step-num" aria-hidden="true">{done ? <Icon node={Check} /> : item.step}</span>
                <span className="ap-step-label">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {step === 1 && (
        <div className="ap-step ap-step-split">
          <div className="ap-quiz" key={question}>
            <QuizProgress at={questionAt} count={questions.length} />

            {question === "audience" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">Who should see your ad?</h1>
                <p className="ap-step-lede">Pick one. You can change it before you launch.</p>
                <div className="ap-choices" role="radiogroup" aria-label="Who should see your ad?">
                  <QuizChoice
                    checked={draft.audience === "everyone"}
                    icon={Users}
                    title="Every developer"
                    body={stats === null ? "Your card rotates in front of everyone writing code in ADCode." : `All ${compact(stats.developers)} developers on ADCode, in every language.`}
                    onPick={() => answer({ audience: "everyone", tags: [] })}
                  />
                  <QuizChoice
                    checked={draft.audience === "stack"}
                    icon={Layers}
                    title="Developers in your stack"
                    body="Only people working in the languages, frameworks and tools you pick. Matched on their device, no code leaves it."
                    onPick={() => answer({ audience: "stack" })}
                  />
                </div>
              </>
            )}

            {question === "tags" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">Which stack is your product for?</h1>
                <p className="ap-step-lede">Pick every language, framework, tool or platform that fits. Your card shows to developers working in any of them.</p>
                <div className="ap-tags">
                  <TagPicker selected={draft.tags} onChange={(tags) => update({ tags })} emptyHint="Pick at least one. To reach everyone instead, go back and choose Every developer." />
                </div>
              </>
            )}

            {question === "where" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">Where in the world?</h1>
                <p className="ap-step-lede">Pick one.</p>
                <div className="ap-choices" role="radiogroup" aria-label="Where in the world?">
                  <QuizChoice checked={draft.where === "world"} icon={Globe} title="Worldwide" body="Every country ADCode is used in." onPick={() => answer({ where: "world", regions: [] })} />
                  <QuizChoice checked={draft.where === "regions"} icon={MapPin} title="Chosen countries" body="Only developers connecting from the regions you sell in." onPick={() => answer({ where: "regions" })} />
                </div>
              </>
            )}

            {question === "regions" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">Which countries do you sell in?</h1>
                <p className="ap-step-lede">Pick at least one. Developers elsewhere won&apos;t see this campaign.</p>
                <RegionPicker selected={draft.regions} onChange={(regions) => update({ regions })} />
              </>
            )}

            <StepActions error={shownError} onBack={backward()} onNext={forward} nextLabel={nextLabel} />
          </div>
          <LiveReach />
        </div>
      )}

      {step === 2 && question !== null && (
        <div className="ap-step ap-step-form">
          <div className="ap-form ap-quiz" key={question}>
            <QuizProgress at={questionAt} count={questions.length} />

            {question === "url" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">Where should a click take people?</h1>
                <p className="ap-step-lede">The page your card links to. We read your name, logo and a first line from it, and you can change any of them.</p>
                <div className="field">
                  <label htmlFor="ap-url">Destination URL</label>
                  <input
                    id="ap-url"
                    className="input"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    placeholder="https://yourproduct.com/developers"
                    value={draft.url}
                    onChange={(event) => update({ url: event.target.value })}
                    onBlur={() => settleUrl()}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); forward(); } }}
                  />
                  <SiteScan state={site.state} onUndo={undoSite} />
                </div>
              </>
            )}

            {question === "brand" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">What is your product called?</h1>
                <p className="ap-step-lede">Shown on the card, and the name of your advertiser account.</p>
                <div className="field">
                  <label htmlFor="ap-brand">Brand name</label>
                  <input
                    id="ap-brand"
                    className="input"
                    maxLength={LIMITS.brand}
                    placeholder="Your product"
                    value={draft.brand}
                    onChange={(event) => update({ brand: event.target.value })}
                    onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); forward(); } }}
                  />
                </div>
              </>
            )}

            {question === "logo" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">Add your logo</h1>
                <p className="ap-step-lede">Square works best. It is resized here, so there is nothing to host.</p>
                <LogoDrop label="Logo" hint="PNG, JPG, SVG or WebP." value={draft.logo} onChange={(logo) => update({ logo })} />
                <details className="ap-more">
                  <summary>Different logo for dark themes</summary>
                  <LogoDrop label="Logo for dark themes" hint="Only needed if your logo disappears on a dark background." value={draft.darkLogo} onChange={(darkLogo) => update({ darkLogo })} />
                </details>
              </>
            )}

            {question === "message" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">What should your card say?</h1>
                <p className="ap-step-lede">One short line developers read in a glance. The preview shows it at its real size.</p>
                <div className="ap-ads">
                  {draft.ads.length > 1 && (
                    <div className="ap-ad-tabs" role="tablist" aria-label="Ads in this campaign">
                      {draft.ads.map((_, index) => (
                        <button key={index} type="button" role="tab" aria-selected={index === Math.min(editing, draft.ads.length - 1)} onClick={() => setEditing(index)}>
                          Ad {index + 1}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="field">
                    <label htmlFor="ap-headline">{draft.ads.length > 1 ? `Message for ad ${Math.min(editing, draft.ads.length - 1) + 1}` : "Your message"}</label>
                    <input id="ap-headline" className="input" maxLength={LIMITS.headline} placeholder="Find the line that broke prod" value={ad.headline} onChange={(event) => setAd({ headline: event.target.value })} />
                    <span className="field-hint">{ad.headline.length}/{LIMITS.headline}. The card is small, so shorter reads better.</span>
                  </div>
                  <div className="field">
                    <label htmlFor="ap-body">Supporting line <small>optional</small></label>
                    <input id="ap-body" className="input" maxLength={LIMITS.body} placeholder="Free for small teams" value={ad.body} onChange={(event) => setAd({ body: event.target.value })} />
                  </div>
                  <div className="ap-ad-actions">
                    {draft.ads.length < MAX_ADS && (
                      <button
                        type="button"
                        className="ap-link"
                        onClick={() => {
                          update({ ads: [...draft.ads, { headline: "", body: "" }] });
                          setEditing(draft.ads.length);
                        }}
                      >
                        <Icon node={Plus} />Add another version
                      </button>
                    )}
                    {draft.ads.length > 1 && (
                      <button
                        type="button"
                        className="ap-link ap-link-quiet"
                        onClick={() => {
                          const at = Math.min(editing, draft.ads.length - 1);
                          update({ ads: draft.ads.filter((_, index) => index !== at) });
                          setEditing(Math.max(0, at - 1));
                        }}
                      >
                        <Icon node={X} />Remove this version
                      </button>
                    )}
                  </div>
                  <p className="field-hint">Versions share your budget and rotate, so you can see which message gets clicked.</p>
                </div>
              </>
            )}

            <StepActions error={shownError} onBack={backward()} onNext={forward} nextLabel={nextLabel} />
          </div>
          <aside className="ap-live-preview" aria-label="Live preview">
            <h2>Live preview</h2>
            <p>The card exactly as it appears in the editor, at the same size.</p>
            <CardPreviewPanel card={{ brand: draft.brand, headline: ad.headline, body: ad.body, logo: draft.logo, darkLogo: draft.darkLogo }} />
          </aside>
        </div>
      )}

      {step === 3 && question !== null && (
        <div className="ap-step ap-step-form">
          <div className="ap-form ap-quiz" key={question}>
            <QuizProgress at={questionAt} count={questions.length} />

            {question === "budget" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">How much do you want to spend in total?</h1>
                <p className="ap-step-lede">The campaign stops the moment this is used. Nothing is charged until you add credits.</p>
                <div className="ap-choices" role="radiogroup" aria-label="How much do you want to spend in total?">
                  {BUDGETS.map((amount) => (
                    <QuizChoice
                      key={amount}
                      checked={!budgetOwn && draft.budget === amount}
                      icon={Coins}
                      title={`$${amount}`}
                      body={viewsFor(amount)}
                      onPick={() => { setBudgetOwn(false); answer({ budget: amount }); }}
                    />
                  ))}
                  <QuizChoice
                    checked={budgetOwn}
                    icon={PencilLine}
                    title="Another amount"
                    body="Anything from $1 to $100,000."
                    onPick={() => { setBudgetOwn(true); requestAnimationFrame(() => document.getElementById("ap-budget")?.focus()); }}
                  />
                </div>
                {budgetOwn && (
                  <div className="field ap-quiz-own">
                    <label htmlFor="ap-budget">Total budget</label>
                    <div className="ap-money">
                      <span aria-hidden="true">$</span>
                      <input id="ap-budget" className="input" inputMode="decimal" value={draft.budget} onChange={(event) => update({ budget: event.target.value.replace(/^\$/, "") })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); forward(); } }} />
                    </div>
                  </div>
                )}
              </>
            )}

            {question === "bid" && (
              <>
                <h1 ref={heading} tabIndex={-1} className="ap-quiz-q">What is the most you will pay per 500 views?</h1>
                <p className="ap-step-lede">Every slot is a second-price auction, so you often pay less than this.</p>
                <div className="ap-choices" role="radiogroup" aria-label="What is the most you will pay per 500 views?">
                  <QuizChoice
                    checked={!bidOwn && Number(draft.bid) === FLOOR}
                    icon={Coins}
                    title={`$${FLOOR.toFixed(2)}, the lowest bid`}
                    body="The cheapest views. When demand is high, you win fewer slots."
                    onPick={() => { setBidOwn(false); answer({ bid: FLOOR.toFixed(2) }); }}
                  />
                  {going !== null && (
                    <QuizChoice
                      checked={!bidOwn && Number(draft.bid) === going}
                      icon={TrendingUp}
                      title={`$${going.toFixed(2)}, what slots clear at now`}
                      body="Keeps your card in rotation while other advertisers bid."
                      onPick={() => { setBidOwn(false); answer({ bid: going.toFixed(2) }); }}
                    />
                  )}
                  <QuizChoice
                    checked={bidOwn}
                    icon={PencilLine}
                    title="Set my own maximum"
                    body={`From $${FLOOR.toFixed(2)} to $50 per 500 views.`}
                    onPick={() => { setBidOwn(true); requestAnimationFrame(() => document.getElementById("ap-bid")?.focus()); }}
                  />
                </div>
                {bidOwn && (
                  <div className="field ap-quiz-own">
                    <label htmlFor="ap-bid">Maximum bid per 500 verified views</label>
                    <div className="ap-money">
                      <span aria-hidden="true">$</span>
                      <input id="ap-bid" className="input" inputMode="decimal" value={draft.bid} onChange={(event) => update({ bid: event.target.value.replace(/^\$/, "") })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); forward(); } }} />
                    </div>
                  </div>
                )}
                <ClearingPrice />
              </>
            )}

            <StepActions error={shownError} onBack={backward()} onNext={forward} nextLabel={nextLabel} />
          </div>
          <aside className="ap-live-preview ap-estimate-side" aria-label="What this budget buys">
            <h2>What it buys</h2>
            {estimate === null ? (
              <p>Choose a budget and a bid to see the range.</p>
            ) : (
              <>
                <strong>{range(estimate.viewsLow, estimate.viewsHigh)}</strong>
                <span>verified views</span>
                <p>From all blocks clearing at your bid to all clearing at the ${FLOOR.toFixed(2)} floor.</p>
              </>
            )}
          </aside>
        </div>
      )}

      {step === 4 && (
        <div className="ap-step ap-review">
          <header className="ap-review-head">
            <div>
              <h1 ref={heading} tabIndex={-1}>Your campaign is ready</h1>
              <p className="ap-step-lede">Check each answer and change any of them. Nothing is saved to your account until you launch.</p>
            </div>
            <div className="ap-review-actions">
              <button type="button" className="ap-btn ap-btn-primary" onClick={() => void launch()} disabled={launching !== null} aria-busy={launching !== null}>
                {launching !== null ? `${launching}…` : signedIn ? "Launch campaign" : "Sign in to launch"}
              </button>
            </div>
          </header>

          <ul className="ap-review-rows" aria-label="Your answers">
            {([
              { q: "audience", label: "Who sees it", value: draft.audience === "stack" ? `Developers using ${stackSummary(draft.tags)}` : "Every developer" },
              { q: "where", label: "Where", value: draft.where === "regions" ? regionSummary(draft.regions) : "Worldwide" },
              { q: "url", label: "Clicks open", value: draft.url.replace(/^https:\/\//, "") },
              { q: "brand", label: "Brand", value: draft.brand.trim() },
              { q: "logo", label: "Logo", value: draft.logo === null ? "None" : draft.darkLogo !== null ? "Added, with a version for dark themes" : "Added, used on light and dark themes", logo: draft.logo },
              { q: "message", label: draft.ads.length > 1 ? `Messages (${draft.ads.length})` : "Message", value: `"${draft.ads[0]?.headline.trim() ?? ""}"${draft.ads.length > 1 ? ` and ${draft.ads.length - 1} more` : ""}` },
              { q: "budget", label: "Total budget", value: money(dollarsToMicros(draft.budget) ?? "0"), money: true },
              { q: "bid", label: "Most per 500 views", value: `${Number(draft.bid).toFixed(2)}`, money: true },
            ] satisfies { q: Question; label: string; value: string; logo?: string | null; money?: boolean }[]).map((row) => (
              <li key={row.q}>
                <span className="ap-review-label">{row.label}</span>
                <span className={row.money === true ? "ap-review-value money" : "ap-review-value"}>
                  {row.logo !== undefined && row.logo !== null && (
                    // eslint-disable-next-line @next/next/no-img-element -- a data: URL at its rendered size
                    <img src={row.logo} alt="" width={22} height={22} />
                  )}
                  {row.value}
                </span>
                <button type="button" className="ap-link" onClick={() => change(row.q)} disabled={launching !== null} aria-label={`Change ${row.label.toLowerCase()}`}>Change</button>
              </li>
            ))}
          </ul>

          {estimate !== null && (
            <dl className="ap-estimate">
              <div><dt>Verified views</dt><dd>{range(estimate.viewsLow, estimate.viewsHigh)}</dd></div>
              {estimate.clicksLow !== null && estimate.clicksHigh !== null && (
                <div><dt>Clicks</dt><dd>{range(estimate.clicksLow, estimate.clicksHigh)}</dd></div>
              )}
              <p>
                Over the whole budget, from every block clearing at your ${Number(draft.bid).toFixed(2)} bid to every block at the floor.
                {estimate.clickRateSource === "yours" && " Clicks use your campaigns' click rate so far."}
                {estimate.clickRateSource === "network" && " Clicks use the click rate across ADCode right now."}
              </p>
            </dl>
          )}

          <div className="field ap-review-name">
            <label htmlFor="ap-name">Campaign name <small>optional</small></label>
            <input id="ap-name" className="input" maxLength={80} placeholder={defaultCampaignName(draft.brand.trim() || "Your brand")} value={draft.name} onChange={(event) => update({ name: event.target.value })} disabled={launching !== null} />
            <span className="field-hint">Only you see this.</span>
          </div>

          {launchError !== null && <div className="ap-banner" data-tone="error" role="alert"><p>{launchError}</p></div>}
          <FundingNote budgetMicros={dollarsToMicros(draft.budget)} />

          {needSignIn && auth.user === null && (
            <div className="ap-signin" role="region" aria-label="Sign in to launch">
              <p>Your campaign is saved in this tab. Sign in or create an account and it launches straight away.</p>
              <SignInCard heading="Sign in to launch your campaign" audience="advertiser" headingTag="h2" />
            </div>
          )}

          <AdPreviews ads={previewAds} />

          <p className="ap-review-foot">
            <button type="button" className="ap-link ap-link-quiet" onClick={startOver} disabled={launching !== null}><Icon node={RotateCcw} />Start over</button>
          </p>
        </div>
      )}
    </div>
  );
}

function StepActions({ error, onBack, onNext, nextLabel = "Continue" }: { error: string | null; onBack?: (() => void) | undefined; onNext: () => void; nextLabel?: string }) {
  return (
    <div className="ap-step-actions">
      {error !== null && <p className="ap-field-error" role="alert">{error}</p>}
      <div>
        {onBack !== undefined && <button type="button" className="ap-btn ap-btn-ghost" onClick={onBack}><Icon node={ArrowLeft} />Back</button>}
        <button type="button" className="ap-btn ap-btn-primary" onClick={onNext}>{nextLabel}<Icon node={ArrowRight} /></button>
      </div>
    </div>
  );
}

/** Whether the balance covers the budget, which is what decides if launch means live. */
function FundingNote({ budgetMicros }: { budgetMicros: string | null }) {
  const portal = usePortal();
  if (budgetMicros === null) return null;
  const budget = BigInt(budgetMicros);
  const available = BigInt(portal.advertiser?.availableMicros ?? "0");
  if (portal.advertiser !== null && available >= budget) {
    return (
      <div className="ap-banner" data-tone="ok">
        <p>Your {money(available.toString())} balance covers this budget, so it goes live when you launch. Cards pass automated checks on submit; a new advertiser's first ads are also looked at by a person, usually within a day, and go live by themselves once approved.</p>
      </div>
    );
  }
  const short = budget - available;
  return (
    <div className="ap-banner" data-tone="info">
      <p>
        Launching saves the campaign and its ads. It starts serving once you add {money(short.toString())} in credits, which you can do on the next screen.
        Nothing is charged until then.
      </p>
      {/* Somebody who has never deposited is who the first-deposit match is for. */}
      {(portal.advertiser === null || portal.advertiser.fundedMicros === "0") && <MatchOffer variant="inline" />}
    </div>
  );
}

/** "Tracewell" from "tracewell.dev": a starting point for the brand name, always editable. */
function titleFromDomain(domain: string): string {
  const name = domain.split(".")[0] ?? "";
  return name.length === 0 ? "" : name.slice(0, 1).toUpperCase() + name.slice(1, LIMITS.brand);
}

/** The auction's clearing price, refreshed each minute; null until `/v1/demand` answers. */
function useDemand(): DemandView | null {
  const [demand, setDemand] = useState<DemandView | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => void fetchDemand(controller.signal).then((next) => { if (next !== null) setDemand(next); });
    load();
    const timer = setInterval(load, 60_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, []);
  return demand;
}
