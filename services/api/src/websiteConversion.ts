/**
 * The website's conversion funnel: from the page a visit landed on to the button it pressed,
 * the account it made and the campaign it started - by landing page, channel, country, device
 * and day, with the drop-off at each step and how yesterday compares with the day before.
 *
 * A visit is the site's anonymous analytics session (only visitors who allowed analytics are
 * counted). Steps, each counted for visits that reached it after landing:
 *
 *   Landed          a page view starts the visit; its path is the landing page.
 *   Pressed a button "Open ADCode in browser" (`web_app_open`), the desktop app (`desktop_app_click`,
 *                   a download, a copied install command, sent to desktop) or advertising
 *                   (`advertise_click`, or opening the advertiser portal).
 *   Made an account  `sign_up` or `advertiser_created`, after a button.
 *   Made a campaign  `campaign_created`, after a button.
 *
 * The browser editor signs people in on its own site, so a browser visit's account and first
 * chat happen where this funnel cannot see them; Admin > Retention > Activation counts those.
 *
 * Production counts in Postgres (`read_website_conversion`, migration 20261206170000) so a
 * 90-day report reads no raw rows into the Worker; `conversionFromEvents` is the same rules in
 * TypeScript, the specification the SQL is checked against.
 */
import { channel, type WebsiteEvent } from "./websiteAnalytics.ts";

export const STEP_KEYS = ["landed", "cta", "browser", "desktop", "advertise", "account", "campaign"] as const;
export type StepKey = (typeof STEP_KEYS)[number];
export type StepCounts = { readonly [K in StepKey]: number };
export interface ConversionRow extends StepCounts { readonly label: string }
export const BREAKDOWNS = ["landing", "channel", "country", "device", "day"] as const;
export type Breakdown = (typeof BREAKDOWNS)[number];

/** `read_website_conversion`. */
export interface RawConversion {
  readonly totals: StepCounts;
  readonly breakdowns: Partial<Record<Breakdown, readonly ConversionRow[]>>;
  readonly buttons: readonly { readonly label: string; readonly sessions: number }[];
}

const BROWSER = new Set(["web_app_open"]);
const DESKTOP = new Set(["desktop_app_click", "download_click", "install_copy", "send_to_desktop"]);
const BUTTONS = new Set([...BROWSER, ...DESKTOP, "advertise_click"]);
const PORTAL = new Set(["/portal", "/portal/campaigns/new"]);

const utcDay = (at: number): string => new Date(at).toISOString().slice(0, 10);
const zero = (): Record<StepKey, number> => ({ landed: 0, cta: 0, browser: 0, desktop: 0, advertise: 0, account: 0, campaign: 0 });

/** The specification: the same answer `read_website_conversion` gives, from raw events. */
export function conversionFromEvents(input: readonly WebsiteEvent[], start: number, end: number): RawConversion {
  const at = (e: WebsiteEvent): number => e.occurredAt ?? e.receivedAt;
  const events = [...new Map(input.filter((e) => at(e) >= start && at(e) < end).map((e) => [e.id, e])).values()];
  const bySession = new Map<string, WebsiteEvent[]>();
  for (const e of events) bySession.set(e.session, [...(bySession.get(e.session) ?? []), e]);
  const totals = zero();
  const groups: Record<Breakdown, Map<string, Record<StepKey, number>>> = { landing: new Map(), channel: new Map(), country: new Map(), device: new Map(), day: new Map() };
  const buttons = new Map<string, Set<string>>();
  for (const [session, list] of bySession) {
    const views = list.filter((e) => e.name === "page_view").sort((a, b) => at(a) - at(b) || cmp(a.path, b.path));
    const first = views[0];
    if (first === undefined) continue;
    const after = list.filter((e) => at(e) >= at(first));
    const has = (test: (e: WebsiteEvent) => boolean): boolean => after.some(test);
    const browser = has((e) => BROWSER.has(e.name));
    const desktop = has((e) => DESKTOP.has(e.name));
    const advertise = has((e) => e.name === "advertise_click" || (e.name === "page_view" && PORTAL.has(e.path)));
    const cta = browser || desktop || advertise;
    const reached: Record<StepKey, boolean> = {
      landed: true, cta, browser, desktop, advertise,
      account: cta && has((e) => e.name === "sign_up" || e.name === "advertiser_created"),
      campaign: cta && has((e) => e.name === "campaign_created"),
    };
    const labels: Record<Breakdown, string> = { landing: first.path, channel: first.source, country: first.country ?? "", device: first.device, day: utcDay(at(first)) };
    for (const key of STEP_KEYS) if (reached[key]) totals[key] += 1;
    for (const breakdown of BREAKDOWNS) {
      const row = groups[breakdown].get(labels[breakdown]) ?? zero();
      for (const key of STEP_KEYS) if (reached[key]) row[key] += 1;
      groups[breakdown].set(labels[breakdown], row);
    }
    for (const e of list) {
      if (!BUTTONS.has(e.name)) continue;
      const label = `${e.name}:${e.placement ?? ""}`;
      buttons.set(label, (buttons.get(label) ?? new Set()).add(session));
    }
  }
  const rows = (map: Map<string, Record<StepKey, number>>): ConversionRow[] =>
    [...map].map(([label, counts]) => ({ label, ...counts })).sort((a, b) => b.landed - a.landed || cmp(a.label, b.label)).slice(0, 500);
  return {
    totals,
    breakdowns: Object.fromEntries(BREAKDOWNS.map((b) => [b, rows(groups[b])])),
    buttons: [...buttons].map(([label, set]) => ({ label, sessions: set.size })).sort((a, b) => b.sessions - a.sessions || cmp(a.label, b.label)),
  };
}

/** Postgres `collate "C"`-free ordering both sides agree on: plain code-unit order. */
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/* ── The report the admin page reads ───────────────────────────────────── */

export interface FunnelStep { readonly key: StepKey; readonly label: string; readonly visits: number; readonly lost: number; readonly rate: number | null }
export interface DayChange { readonly day: string; readonly previousDay: string; readonly current: StepCounts; readonly previous: StepCounts }

export interface ConversionReport {
  readonly start: number;
  readonly end: number;
  readonly generatedAt: number;
  readonly funnel: readonly FunnelStep[];
  /** Visits that pressed each kind of button, out of all that landed. */
  readonly buttonsByKind: readonly { readonly key: "browser" | "desktop" | "advertise"; readonly label: string; readonly visits: number }[];
  /** Top 25 each; channels folded (x.com, t.co and twitter are one), empty countries "(unknown)". */
  readonly landing: readonly ConversionRow[];
  readonly channel: readonly ConversionRow[];
  readonly country: readonly ConversionRow[];
  readonly device: readonly ConversionRow[];
  /** Every day of the window, oldest first, empty days included. */
  readonly daily: readonly ConversionRow[];
  /** The last full UTC day against the one before it; null when the window has fewer than two full days. */
  readonly dayChange: DayChange | null;
  /** Today so far (UTC). */
  readonly today: StepCounts | null;
  readonly buttons: readonly { readonly label: string; readonly sessions: number }[];
}

const STEP_LABELS: Record<"landed" | "cta" | "account" | "campaign", string> = {
  landed: "Landed on the site",
  cta: "Pressed a main button",
  account: "Created an account",
  campaign: "Created a campaign",
};

export function conversionFunnel(totals: StepCounts): FunnelStep[] {
  const keys = ["landed", "cta", "account", "campaign"] as const;
  return keys.map((key, index) => {
    const previous = index === 0 ? null : totals[keys[index - 1]!];
    return {
      key, label: STEP_LABELS[key], visits: totals[key],
      lost: previous === null ? 0 : Math.max(0, previous - totals[key]),
      rate: previous === null ? null : previous === 0 ? null : totals[key] / previous,
    };
  });
}

/** Rows folded under a new label and summed, biggest first. */
function fold(rows: readonly ConversionRow[] | undefined, label: (raw: string) => string, limit: number): ConversionRow[] {
  const sums = new Map<string, Record<StepKey, number>>();
  for (const row of rows ?? []) {
    const key = label(row.label);
    const sum = sums.get(key) ?? zero();
    for (const step of STEP_KEYS) sum[step] += Number(row[step] ?? 0);
    sums.set(key, sum);
  }
  return [...sums].map(([name, counts]) => ({ label: name, ...counts })).sort((a, b) => b.landed - a.landed || cmp(a.label, b.label)).slice(0, limit);
}

export function conversionReport(raw: RawConversion, start: number, end: number, now: number): ConversionReport {
  const days = new Map((raw.breakdowns.day ?? []).map((row) => [row.label, row]));
  const daily: ConversionRow[] = [];
  for (let at = start; at < end; at += 86_400_000) {
    const day = utcDay(at);
    const row = days.get(day);
    daily.push(row === undefined ? { label: day, ...zero() } : fold([row], () => day, 1)[0]!);
  }
  const today = utcDay(now);
  const full = daily.filter((row) => row.label < today);
  const last = full.at(-1), before = full.at(-2);
  const counts = (row: ConversionRow): StepCounts => Object.fromEntries(STEP_KEYS.map((key) => [key, row[key]])) as StepCounts;
  const todayRow = daily.find((row) => row.label === today);
  return {
    start, end, generatedAt: now,
    funnel: conversionFunnel(raw.totals),
    buttonsByKind: [
      { key: "browser", label: "Open ADCode in browser", visits: raw.totals.browser },
      { key: "desktop", label: "Get the desktop app", visits: raw.totals.desktop },
      { key: "advertise", label: "Start advertising", visits: raw.totals.advertise },
    ],
    landing: fold(raw.breakdowns.landing, (label) => label, 25),
    channel: fold(raw.breakdowns.channel, channel, 25),
    country: fold(raw.breakdowns.country, (label) => label || "(unknown)", 25),
    device: fold(raw.breakdowns.device, (label) => label, 5),
    daily,
    dayChange: last !== undefined && before !== undefined ? { day: last.label, previousDay: before.label, current: counts(last), previous: counts(before) } : null,
    today: todayRow === undefined ? null : counts(todayRow),
    buttons: raw.buttons.slice(0, 40),
  };
}
