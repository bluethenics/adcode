/**
 * The campaign builder's draft, seeded from outside the builder.
 *
 * The builder keeps its four steps in sessionStorage under `DRAFT_KEY` so a half-built
 * campaign survives a reload and the round trip through sign-in. The advertiser page lets a
 * visitor pick an audience, write a card and choose a budget before they ever open the
 * builder; this writes those choices into the same draft, so "Start a campaign" opens a
 * builder that already holds what they did, instead of asking them to do it again.
 *
 * Only fields the builder already validates are written, and each is checked here first: a
 * seed can never put the builder into a state its own steps would refuse.
 */
export const DRAFT_KEY = "adcode-campaign-draft";

/**
 * Where "New campaign like this" (a campaign's Audience tab) puts a draft it replaces, so the
 * builder can offer it back instead of losing it.
 */
export const DRAFT_SET_ASIDE_KEY = "adcode-campaign-draft-set-aside";

const TAG = /^(lang|fw|tool|platform):[a-z]+$/;
const COUNTRY = /^[A-Z]{2}$/;

export interface DraftSeed {
  audience?: "everyone" | "stack";
  tags?: readonly string[];
  where?: "world" | "regions";
  regions?: readonly string[];
  url?: string;
  brand?: string;
  headline?: string;
  body?: string;
  /** Whole dollars, as the builder's budget field holds them. */
  budget?: string;
}

type Saved = Record<string, unknown> & { ads?: { headline: string; body: string }[] };

function read(storage: Storage): Saved {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(DRAFT_KEY) ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Saved) : {};
  } catch {
    return {};
  }
}

export function seedCampaignDraft(seed: DraftSeed, storage: Storage = sessionStorage): void {
  const next: Saved = { ...read(storage) };
  if (seed.audience !== undefined) next["audience"] = seed.audience;
  if (seed.tags !== undefined) next["tags"] = seed.tags.filter((tag) => TAG.test(tag)).slice(0, 45);
  if (seed.where !== undefined) next["where"] = seed.where;
  if (seed.regions !== undefined) next["regions"] = seed.regions.filter((code) => COUNTRY.test(code)).slice(0, 60);
  if (seed.url !== undefined && seed.url.trim().length > 0) next["url"] = seed.url.trim().slice(0, 2048);
  if (seed.brand !== undefined && seed.brand.trim().length > 0) next["brand"] = seed.brand.trim().slice(0, 40);
  if (seed.headline !== undefined || seed.body !== undefined) {
    const ads = Array.isArray(next.ads) && next.ads.length > 0 ? [...next.ads] : [{ headline: "", body: "" }];
    const first = ads[0] ?? { headline: "", body: "" };
    ads[0] = {
      headline: seed.headline !== undefined && seed.headline.trim().length > 0 ? seed.headline.trim().slice(0, 80) : first.headline,
      body: seed.body !== undefined && seed.body.trim().length > 0 ? seed.body.trim().slice(0, 160) : first.body,
    };
    next.ads = ads;
  }
  if (seed.budget !== undefined && /^[1-9][0-9]{0,5}$/.test(seed.budget)) next["budget"] = seed.budget;

  // "Only these countries" with none picked is a state the builder refuses; it means worldwide.
  if (next["where"] === "regions" && (!Array.isArray(next["regions"]) || next["regions"].length === 0)) next["where"] = "world";

  // Open on the first step that still needs something: who sees it, then the ad.
  const tags = Array.isArray(next["tags"]) ? next["tags"] : [];
  const audienceDone = next["audience"] === "everyone" || (next["audience"] === "stack" && tags.length > 0);
  next["step"] = audienceDone ? 2 : 1;
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify(next));
  } catch {
    // Storage blocked or full: the builder simply opens empty.
  }
}
