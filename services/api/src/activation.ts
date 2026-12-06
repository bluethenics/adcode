/**
 * Activation: how far new installs get, how long it takes them, which features they find and
 * where they stop - read by Admin > Retention > Activation.
 *
 * The editor sends activation events next to its retention events on `POST /v1/milestones`,
 * under their own `activation` key, only while Help improve ADCode is on. Each is a fixed name
 * with a code from a fixed list and a time (the feature code is checked by a pattern, for the
 * reason given at `FEATURE_CODE`). They are stored in `retention_events` like any retention
 * event, so the hourly rollup keeps their first time and counts per account with no change,
 * and `read_activation_summary` (migration 20261206170000) reads the rolled-up rows.
 *
 * Under spec D1 the service keeps its own copy of the vocabulary; the editor's is
 * `packages/retention/src/activation.ts`, and `packages/retention/test/apiCopy.test.ts` fails if
 * they drift.
 */

const CLI_IDS = ["claude", "codex", "opencode", "gemini", "freebuff"];

export const ACTIVATION_EVENTS = ["platform", "model_connected", "connect_failed", "agent_run", "feature_used"] as const;
export type ActivationEventName = (typeof ACTIVATION_EVENTS)[number];
export const CONNECT_KINDS = ["key", "local"] as const;
export const AGENT_RUNS = ["parallel", ...CLI_IDS.map((id) => `cli.${id}`)] as const;
/** Must stay inside `retention_events.code`'s check, or an insert fails as a 500 the editor retries for ever. */
export const FEATURE_CODE = /^[a-z0-9][a-z0-9.-]{0,39}$/;

export const ACTIVATION_CODES: { readonly [K in ActivationEventName]: readonly string[] | "feature" } = {
  platform: ["desktop", "web"],
  model_connected: CONNECT_KINDS,
  connect_failed: CONNECT_KINDS,
  agent_run: AGENT_RUNS,
  feature_used: "feature",
};

export const ACTIVATION_PER_REQUEST = 100;

export interface ActivationEvent { readonly name: ActivationEventName; readonly at: number; readonly code: string }

const KNOWN: ReadonlySet<string> = new Set(ACTIVATION_EVENTS);
/** The shape of any name or code a later editor might send: `retention_events.code`'s check. */
const WORD = /^[a-z0-9][a-z0-9._-]{0,39}$/;

/**
 * `activation` from a flush, or null to refuse the lot. An entry of the wrong shape refuses the
 * lot. A well-formed name or code this service does not know yet - a newer editor's agent or
 * kind of model - is skipped instead, never stored: the editor drops a refused flush for good,
 * and its milestones and retention events with it, so one new code must not cost those.
 */
export function parseActivationEvents(raw: unknown): ActivationEvent[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > ACTIVATION_PER_REQUEST) return null;
  const events: ActivationEvent[] = [];
  for (const entry of raw) {
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return null;
    const value = entry as Record<string, unknown>;
    if (Object.keys(value).some((key) => key !== "name" && key !== "at" && key !== "code")) return null;
    const { name, at, code } = value;
    if (typeof name !== "string" || !WORD.test(name)) return null;
    if (typeof at !== "number" || !Number.isSafeInteger(at) || at <= 0) return null;
    if (typeof code !== "string" || !WORD.test(code)) return null;
    if (!KNOWN.has(name)) continue;
    const allowed = ACTIVATION_CODES[name as ActivationEventName];
    if (allowed === "feature" ? !FEATURE_CODE.test(code) : !allowed.includes(code)) continue;
    events.push({ name: name as ActivationEventName, at, code });
  }
  return events;
}

/* ── What the admin page reads ─────────────────────────────────────────── */

export const ACTIVATION_DAY_CHOICES = [7, 14, 30, 60, 90] as const;

/** `?days=` from the page, one of the choices; 30 otherwise. */
export function activationDaysFrom(url: URL): number {
  const value = Number(url.searchParams.get("days"));
  return (ACTIVATION_DAY_CHOICES as readonly number[]).includes(value) ? value : 30;
}

export interface RatePoint { readonly eligible: number; readonly retained: number }

export interface ActivationSummary {
  readonly builtAt: number;
  readonly days: number;
  /** Installs first launched in the window on a version that sends activation events. */
  readonly installs: number;
  readonly platforms: readonly { readonly code: string; readonly users: number }[];
  /** In order; each step counts installs that reached it at any time. */
  readonly funnel: readonly { readonly step: string; readonly users: number }[];
  /** From first launch to the first time of each step, for installs that reached it. */
  readonly timeTo: readonly { readonly step: string; readonly users: number; readonly medianMs: number | null; readonly p75Ms: number | null }[];
  /** Installs that brought their own model, and how; and how many tried and failed. */
  readonly connected: { readonly users: number; readonly byCode: readonly { readonly code: string; readonly users: number }[]; readonly failed: readonly { readonly code: string; readonly users: number }[] };
  readonly agents: readonly { readonly code: string; readonly users: number }[];
  /** Features used by accounts active in the window, most adopted first, with a week-later return for new installs that used it and those that did not. */
  readonly features: readonly { readonly feature: string; readonly users: number; readonly adopters: RatePoint; readonly others: RatePoint }[];
  readonly activeUsers: number;
  /** New installs grouped by the furthest step they reached, with how many have gone quiet and what went wrong for them. */
  readonly stuck: readonly { readonly step: string | null; readonly users: number; readonly silent: number; readonly friction: readonly { readonly key: string; readonly users: number }[] }[];
}

export interface ActivationStore {
  /** Null when migration 20261206170000 is not applied yet. */
  summary(now: number, days: number): Promise<ActivationSummary | null>;
}
