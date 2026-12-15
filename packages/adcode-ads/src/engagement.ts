/**
 * What the app tells the service about itself, and what the service tells everyone running it:
 * bug reports, the daily activity row, retention events, operator notices and release
 * announcements.
 *
 * Pure rules, no Electron and no network. The service refuses a whole request over one field it
 * does not expect (`website/services/api/src/{contract,retention}.ts`), so the limits and names
 * here mirror its own exactly; `test/engagement.test.ts` holds them.
 */

/* ── Reports ───────────────────────────────────────────────────────────────── */

export type ReportKind = "bug" | "feature" | "help" | "other";
export const REPORT_KINDS: readonly ReportKind[] = ["bug", "feature", "help", "other"];
export const REPORT_LIMITS = { title: 120, body: 4000, appVersion: 40, platform: 40 } as const;

export interface ReportDraft {
  readonly kind: ReportKind;
  readonly title: string;
  readonly body: string;
}

export interface ReportPayload extends ReportDraft {
  readonly appVersion: string;
  readonly platform: string;
}

export type ReportOutcome =
  | { readonly ok: true; readonly reportId: string }
  | { readonly ok: false; readonly message: string };

/** The payload the service accepts, or the reason this draft would be refused. */
export function buildReport(
  draft: unknown,
  appVersion: string,
  platform: string,
): ReportPayload | { readonly error: string } {
  if (typeof draft !== "object" || draft === null) return { error: "Nothing to send." };
  const { kind, title, body } = draft as Record<string, unknown>;
  if (typeof kind !== "string" || !REPORT_KINDS.includes(kind as ReportKind))
    return { error: "Choose what kind of report this is." };
  const cleanTitle = typeof title === "string" ? title.trim() : "";
  const cleanBody = typeof body === "string" ? body.trim() : "";
  if (cleanTitle.length === 0) return { error: "Add a short title." };
  if (cleanTitle.length > REPORT_LIMITS.title)
    return { error: `Keep the title under ${REPORT_LIMITS.title} characters.` };
  if (cleanBody.length === 0) return { error: "Describe what happened." };
  if (cleanBody.length > REPORT_LIMITS.body)
    return { error: `Keep the details under ${REPORT_LIMITS.body} characters.` };
  return {
    kind: kind as ReportKind,
    title: cleanTitle,
    body: cleanBody,
    appVersion: appVersion.trim().slice(0, REPORT_LIMITS.appVersion) || "unknown",
    platform: platform.trim().slice(0, REPORT_LIMITS.platform) || "unknown",
  };
}

/* ── Activity ──────────────────────────────────────────────────────────────── */

// oxlint-disable-next-line effecttsgo/global-date -- Plain code shared with the main process; a UTC day is all it needs.
export const utcDay = (at: number): string => new Date(at).toISOString().slice(0, 10);

const DAY_MS = 86_400_000;

/** One UTC day of use not yet delivered: time with a window focused, and launches. */
export interface ActivityDay {
  readonly activeMs: number;
  readonly sessions: number;
}

/**
 * The service's activity row. The editing counters belonged to the old editor; the agent app has
 * no equivalent, so they are zero rather than guessed.
 */
export function activityBody(day: string, value: ActivityDay) {
  return {
    day,
    manualChars: 0,
    agentChars: 0,
    acceptedEdits: 0,
    rejectedEdits: 0,
    filesTouched: 0,
    activeMs: Math.min(DAY_MS, Math.max(0, Math.round(value.activeMs))),
    sessions: Math.min(1000, Math.max(0, Math.round(value.sessions))),
  };
}

/* ── Retention events ──────────────────────────────────────────────────────── */

export const FUNNEL_STEPS = [
  "first_launch",
  "signed_in",
  "project_opened",
  "ai_message",
  "ai_turn_ok",
  "edit_applied",
  "preview_opened",
] as const;

export const FRICTION_EVENTS = [
  "turn_failed",
  "cli_failed",
  "limit_reached",
  "no_api_key",
  "sign_in_needed",
  "sign_in_failed",
  "slow_first_answer",
  "turn_cancelled",
  "crash",
  "renderer_gone",
  "update_failed",
] as const;

const SESSION_EVENTS = ["day_active", "session_start", "session_end"] as const;

export type RetentionEventName =
  | (typeof FUNNEL_STEPS)[number]
  | (typeof FRICTION_EVENTS)[number]
  | (typeof SESSION_EVENTS)[number];

export interface RetentionEvent {
  readonly name: RetentionEventName;
  readonly at: number;
  readonly code?: string;
  readonly ms?: number;
}

const CLI_IDS = ["claude", "codex", "opencode", "gemini", "freebuff"];
const CLI_FAILURES = ["failed", "signed_out", "missing", "stopped_part_way", "empty"];

/** The codes each name may carry: null for none, "version" for an app version. */
const EVENT_CODES: { readonly [K in RetentionEventName]: readonly string[] | "version" | null } = {
  first_launch: null,
  signed_in: ["google", "github", "password"],
  project_opened: ["folder", "new", "recent", "shared"],
  ai_message: null,
  ai_turn_ok: null,
  edit_applied: ["automatic", "review"],
  preview_opened: null,
  day_active: null,
  session_start: "version",
  session_end: ["quit", "update", "unclean"],
  turn_failed: [
    "auth",
    "credits",
    "rate_limit",
    "too_large",
    "model_missing",
    "no_tools",
    "tool_format",
    "network",
    "server",
    "output_limit",
    "thinking_limit",
    "history",
    "refused",
    "setup",
    "other",
  ],
  cli_failed: CLI_IDS.flatMap((cli) => CLI_FAILURES.map((failure) => `${cli}.${failure}`)),
  limit_reached: ["daily", "weekly", "session", "tokens", "credits", "paid", "rate"],
  no_api_key: ["key", "custom", "free_unavailable"],
  sign_in_needed: null,
  sign_in_failed: ["google", "github", "password", "not_configured"],
  slow_first_answer: null,
  turn_cancelled: null,
  crash: ["main_exception", "gpu_gone", "utility_gone"],
  renderer_gone: [
    "crashed",
    "oom",
    "killed",
    "launch-failed",
    "integrity-failure",
    "abnormal-exit",
    "memory-eviction",
  ],
  update_failed: ["check", "download", "install", "prepare"],
};

const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,4}(?:-[a-z0-9.]{1,20})?$/;
const MAX_MS = 86_400_000;
const FUNNEL: ReadonlySet<string> = new Set(FUNNEL_STEPS);
const FRICTION: ReadonlySet<string> = new Set(FRICTION_EVENTS);

/** A first answer slower than this is friction worth naming. */
export const SLOW_FIRST_ANSWER_MS = 20_000;

export const isRetentionEventName = (value: unknown): value is RetentionEventName =>
  typeof value === "string" && Object.hasOwn(EVENT_CODES, value);

/**
 * The event as the service accepts it, or null for an unknown name. The service refuses a whole
 * batch over one code it does not list, so a code off the list is dropped, never sent.
 */
export function retentionEvent(
  name: unknown,
  at: number,
  code?: unknown,
  ms?: unknown,
): RetentionEvent | null {
  if (!isRetentionEventName(name) || !Number.isSafeInteger(at) || at <= 0) return null;
  const allowed = EVENT_CODES[name];
  const keepCode =
    typeof code === "string" &&
    allowed !== null &&
    (allowed === "version" ? VERSION.test(code) : allowed.includes(code));
  const keepMs = typeof ms === "number" && Number.isFinite(ms) && ms >= 0;
  return {
    name,
    at,
    ...(keepCode ? { code } : {}),
    ...(keepMs ? { ms: Math.min(MAX_MS, Math.round(ms)) } : {}),
  };
}

/**
 * How many of one name and code a UTC day keeps: a funnel step or `day_active` once, a kind of
 * friction up to twenty times, so a failure loop says so twenty times, not two thousand.
 */
export function dailyCap(name: RetentionEventName): number {
  if (FUNNEL.has(name) || name === "day_active") return 1;
  return FRICTION.has(name) ? 20 : Number.POSITIVE_INFINITY;
}

/** What the renderer may report; everything else is observed by the main process itself. */
export const RENDERER_EVENTS: ReadonlySet<string> = new Set<RetentionEventName>([
  "project_opened",
  "ai_message",
  "ai_turn_ok",
  "turn_failed",
  "turn_cancelled",
]);

/** What the local server may report through its event files. */
export const SERVER_EVENTS: ReadonlySet<string> = new Set<RetentionEventName>([
  "edit_applied",
  "cli_failed",
  "limit_reached",
  "slow_first_answer",
]);

export function sessionStart(version: string, at: number): RetentionEvent {
  return VERSION.test(version)
    ? { name: "session_start", at, code: version }
    : { name: "session_start", at };
}

export function signedIn(method: string, at: number): RetentionEvent {
  return retentionEvent("signed_in", at, method) ?? { name: "signed_in", at };
}

/** At most this many events per request, as the service allows. */
export const RETENTION_BATCH = 100;

/* ── Model outcomes ────────────────────────────────────────────────────────── */

/** The service's words for how a model request ended (`services/api/src/modelOutcomes.ts`). */
export type ModelOutcome =
  | "ok"
  | "refused"
  | "cancelled"
  | "auth"
  | "credits"
  | "rate_limit"
  | "too_large"
  | "model_missing"
  | "no_tools"
  | "tool_format"
  | "network"
  | "server"
  | "output_limit"
  | "thinking_limit"
  | "history"
  | "other";

export interface ModelOutcomeItem {
  readonly provider: string;
  readonly model: string;
  readonly outcome: ModelOutcome;
  readonly ms: number;
}

/** At most this many outcomes per request, as the service allows. */
export const MODEL_OUTCOME_BATCH = 50;

/** The item as the service accepts it, or null for one it would refuse. */
export function modelOutcomeItem(
  provider: string,
  model: unknown,
  outcome: ModelOutcome,
  ms: number,
): ModelOutcomeItem | null {
  if (!/^[a-z0-9._-]{1,40}$/.test(provider)) return null;
  if (typeof model !== "string" || model.length === 0 || model.length > 200) return null;
  if (/[\0\r\n]/.test(model)) return null;
  return { provider, model, outcome, ms: Math.max(0, Math.min(Math.round(ms), 3_600_000)) };
}

/* ── Agent actions ─────────────────────────────────────────────────────────── */

/** The service's app-usage rules (`services/api/src/appUsage.ts`). */
const APP_USAGE_NAME = /^(?:cmd|page|event|addon):[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/;
export const APP_USAGE_LIMITS = { names: 400, count: 100_000, daysBack: 3 } as const;

/**
 * One day of the ADCode server's computer and browser tool counts as the app-usage report to
 * send, or null when the file holds nothing the service would take.
 */
export function appUsageReport(day: string, raw: unknown) {
  const counts = (raw as { counts?: unknown } | null)?.counts;
  if (typeof counts !== "object" || counts === null || Array.isArray(counts)) return null;
  const kept = Object.entries(counts)
    .filter(
      (entry): entry is [string, number] =>
        APP_USAGE_NAME.test(entry[0]) && Number.isInteger(entry[1]) && entry[1] >= 1,
    )
    .slice(0, APP_USAGE_LIMITS.names)
    .map(([name, count]) => [name, Math.min(APP_USAGE_LIMITS.count, count)] as const);
  return kept.length === 0 ? null : { day, counts: Object.fromEntries(kept) };
}

/* ── Notices ───────────────────────────────────────────────────────────────── */

export interface AdcodeNotice {
  readonly noticeId: string;
  readonly severity: "info" | "warning";
  readonly title: string;
  readonly body: string;
  readonly imageUrl?: string;
  readonly imageAlt?: string;
  /** Button labels only: the links stay in the main process, which opens them. */
  readonly buttons?: readonly string[];
}

export interface ValidNotice {
  readonly notice: AdcodeNotice;
  readonly links: readonly string[];
}

const NOTICE = { title: 100, body: 500, url: 500, buttons: 2, label: 30, alt: 200, count: 3 };

/** An https address with a host and no credentials, or null. */
export function httpsOnly(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0 || value.length > NOTICE.url) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname.includes(".") &&
      url.username === "" &&
      url.password === ""
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** One notice as the server sent it, or null. Extras degrade rather than reject the notice. */
export function parseNotice(raw: unknown): ValidNotice | null {
  if (typeof raw !== "object" || raw === null) return null;
  const record = raw as Record<string, unknown>;
  const { noticeId, severity, title, body } = record;
  if (typeof noticeId !== "string" || noticeId.length === 0 || noticeId.length > 64) return null;
  if (severity !== "info" && severity !== "warning") return null;
  if (typeof title !== "string" || title.length === 0 || title.length > NOTICE.title) return null;
  if (typeof body !== "string" || body.length === 0 || body.length > NOTICE.body) return null;

  const imageUrl = record["imageUrl"] === undefined ? null : httpsOnly(record["imageUrl"]);
  const imageAlt =
    typeof record["imageAlt"] === "string" ? record["imageAlt"].slice(0, NOTICE.alt) : "";
  const labels: string[] = [];
  const links: string[] = [];
  if (Array.isArray(record["buttons"])) {
    for (const button of record["buttons"].slice(0, NOTICE.buttons)) {
      if (typeof button !== "object" || button === null) continue;
      const label = (button as Record<string, unknown>)["label"];
      const url = httpsOnly((button as Record<string, unknown>)["url"]);
      if (typeof label !== "string" || label.trim().length === 0 || label.length > NOTICE.label)
        continue;
      if (url === null || labels.includes(label.trim())) continue;
      labels.push(label.trim());
      links.push(url);
    }
  }
  return {
    notice: {
      noticeId,
      severity,
      title,
      body,
      ...(imageUrl === null ? {} : { imageUrl, imageAlt }),
      ...(labels.length === 0 ? {} : { buttons: labels }),
    },
    links,
  };
}

export function parseNotices(raw: unknown): ValidNotice[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map(parseNotice)
    .filter((one): one is ValidNotice => one !== null)
    .slice(0, NOTICE.count);
}

/* ── Release announcements ─────────────────────────────────────────────────── */

export interface AdcodeAnnouncement {
  readonly updateVia?: "store" | "portable";
  readonly critical?: boolean;
  readonly version: string;
  readonly title: string;
  readonly highlights: readonly string[];
}

const SEMVER = /^(\d{1,4})\.(\d{1,4})\.(\d{1,6})/;

/** Negative when `a` is older than `b`; versions that are not semver sort as oldest. */
export function compareVersions(a: string, b: string): number {
  const left = SEMVER.exec(a);
  const right = SEMVER.exec(b);
  if (left === null || right === null) return left === null ? (right === null ? 0 : -1) : 1;
  for (let index = 1; index <= 3; index += 1) {
    const diff = Number(left[index]) - Number(right[index]);
    if (diff !== 0) return diff;
  }
  return 0;
}

/** Published notes identify a stable release, but cannot guarantee that the Store rollout has reached a device. */
export function pickExternalUpdate(
  releases: readonly unknown[],
  current: string,
  via: NonNullable<AdcodeAnnouncement["updateVia"]>,
  dismissed?: string,
): AdcodeAnnouncement | null {
  const stable = /^\d{1,4}\.\d{1,4}\.\d{1,6}$/;
  if (!stable.test(current)) return null;
  let newest = current;
  for (const item of releases) {
    if (typeof item !== "object" || item === null) continue;
    const { version, publishedAt } = item as Record<string, unknown>;
    if (
      typeof version !== "string" ||
      !stable.test(version) ||
      typeof publishedAt !== "number" ||
      !Number.isFinite(publishedAt) ||
      publishedAt <= 0 ||
      compareVersions(version, newest) <= 0
    )
      continue;
    newest = version;
  }
  if (newest === current || (dismissed && compareVersions(newest, dismissed) <= 0)) return null;
  return { updateVia: via, version: newest, title: `ADCode ${newest}`, highlights: [] };
}

/** Published versions older than `below`, for writing off as seen on a machine's first run. */
export function releaseVersions(raw: unknown, below: string): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((one) =>
      typeof one === "object" && one !== null ? (one as Record<string, unknown>)["version"] : null,
    )
    .filter(
      (version): version is string =>
        typeof version === "string" && SEMVER.test(version) && compareVersions(version, below) < 0,
    );
}

/**
 * The newest announced release this build already has and this machine has not been shown, or
 * null. A release newer than the running app is left for the update to bring.
 */
export function pickAnnouncement(
  raw: unknown,
  currentVersion: string,
  seen: ReadonlySet<string>,
): AdcodeAnnouncement | null {
  if (!Array.isArray(raw)) return null;
  // Only news: nothing at or below the newest version this machine was already shown.
  const newestSeen = [...seen].reduce(
    (newest, version) => (compareVersions(version, newest) > 0 ? version : newest),
    "0.0.0",
  );
  let best: AdcodeAnnouncement | null = null;
  for (const one of raw) {
    if (typeof one !== "object" || one === null) continue;
    const record = one as Record<string, unknown>;
    const { version, title, highlights, announce } = record;
    if (announce !== true || typeof version !== "string" || !SEMVER.test(version)) continue;
    if (typeof title !== "string" || title.trim().length === 0) continue;
    if (compareVersions(version, newestSeen) <= 0) continue;
    if (compareVersions(version, currentVersion) > 0) continue;
    if (best !== null && compareVersions(version, best.version) <= 0) continue;
    best = {
      version,
      ...(record["critical"] === true ? { critical: true } : {}),
      title: title.trim().slice(0, 120),
      highlights: Array.isArray(highlights)
        ? highlights
            .filter((line): line is string => typeof line === "string" && line.trim().length > 0)
            .slice(0, 3)
            .map((line) => line.trim().slice(0, 200))
        : [],
    };
  }
  return best;
}
