/**
 * Activation events: the steps that show a new person getting value, beyond the retention
 * funnel - whether they brought their own model, ran an agent, and which features they found.
 *
 * Same rules as `events.ts`: a fixed name, a code from a fixed list, a time. Nothing a person
 * typed can travel. They ride the same flush as retention events but under their own key
 * (`activation`), so an API that does not know them yet skips them instead of refusing the
 * whole batch - an older API refuses a batch with an unknown retention name, and the editor
 * drops a refused batch for good.
 *
 * The service stores them in the same table as retention events (the hourly rollup keeps the
 * first time and a count of every name, so nothing in the rollup changes) and keeps its own
 * copy of this vocabulary (`services/api/src/activation.ts`); `test/apiCopy.test.ts` fails if
 * the two drift.
 */
import { CLI_IDS } from "./events.ts";

export const ACTIVATION_EVENTS = ["platform", "model_connected", "connect_failed", "agent_run", "feature_used"] as const;
export type ActivationEventName = (typeof ACTIVATION_EVENTS)[number];

/** How a person brought their own model: a provider's API key, or a model on this machine (Ollama). */
export const CONNECT_KINDS = ["key", "local"] as const;

/** Agent runs that are more than an ordinary chat turn: Run in parallel, or a turn handed to a CLI agent. */
export const AGENT_RUNS = ["parallel", ...CLI_IDS.map((id) => `cli.${id}`)] as const;

/**
 * A feature from the feature catalogue (`@adcode/help`), lower-cased: `community.plugins`.
 *
 * The one code checked by a pattern rather than a list, for a stated reason: the catalogue
 * grows every release, and a list here would make an API one release behind refuse every
 * batch carrying a new feature. The pattern has no slash, space, colon or upper case and stops
 * at 40 characters, so a path, a prompt or a name cannot fit; the editor sends only ids it
 * found in the catalogue.
 */
export const FEATURE_CODE = /^[a-z0-9][a-z0-9.-]{0,39}$/;

export const ACTIVATION_CODES: { readonly [K in ActivationEventName]: readonly string[] | "feature" } = {
  platform: ["desktop", "web"],
  model_connected: CONNECT_KINDS,
  connect_failed: CONNECT_KINDS,
  agent_run: AGENT_RUNS,
  feature_used: "feature",
};

export interface ActivationEvent {
  readonly name: ActivationEventName;
  /** Epoch milliseconds. */
  readonly at: number;
  /** Every activation event has a code: it is the whole point of the event. */
  readonly code: string;
}

const KNOWN: ReadonlySet<string> = new Set(ACTIVATION_EVENTS);

export function isActivationEventName(value: unknown): value is ActivationEventName {
  return typeof value === "string" && KNOWN.has(value);
}

/** The catalogue id as a code, or null when it cannot be one. */
export function featureCode(featureId: string): string | null {
  const code = featureId.toLowerCase();
  return FEATURE_CODE.test(code) ? code : null;
}

/** The one way an activation event becomes sendable; null for anything that is not exactly one. */
export function sanitizeActivation(raw: unknown): ActivationEvent | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (Object.keys(value).some((key) => key !== "name" && key !== "at" && key !== "code")) return null;
  const { name, at, code } = value;
  if (!isActivationEventName(name)) return null;
  if (typeof at !== "number" || !Number.isSafeInteger(at) || at <= 0) return null;
  if (typeof code !== "string") return null;
  const allowed = ACTIVATION_CODES[name];
  if (allowed === "feature" ? !FEATURE_CODE.test(code) : !allowed.includes(code)) return null;
  return { name, at, code };
}

/** At most this many distinct features per launch: enough for any real session, never a flood. */
export const FEATURES_PER_LAUNCH = 40;
/** A machine offline for weeks keeps the earliest of these and drops the rest. */
export const MAX_PENDING_ACTIVATION = 200;
/** At most this many travel in one request; the service refuses more. */
export const MAX_ACTIVATION_PER_REQUEST = 100;

/**
 * What one launch may send: each name with each code once - "did this person ever connect a
 * key", not how often - and at most `FEATURES_PER_LAUNCH` features, so feature use can never
 * crowd retention events out of the pending queue.
 */
export class ActivationBudget {
  private readonly seen = new Set<string>();
  private features = 0;

  admit(raw: unknown): ActivationEvent | null {
    const event = sanitizeActivation(raw);
    if (event === null) return null;
    const key = `${event.name}:${event.code}`;
    if (this.seen.has(key)) return null;
    if (event.name === "feature_used") {
      if (this.features >= FEATURES_PER_LAUNCH) return null;
      this.features += 1;
    }
    this.seen.add(key);
    return event;
  }
}

/**
 * Which feature a command belongs to, from the catalogue's command lists (a command belongs
 * to exactly one feature - `features.test.ts` enforces it). Built once by the caller.
 */
export function commandFeatureIndex(children: Readonly<Record<string, readonly string[]>>): ReadonlyMap<string, string> {
  const index = new Map<string, string>();
  for (const [feature, commands] of Object.entries(children)) {
    const code = featureCode(feature);
    if (code === null) continue;
    for (const command of commands) if (!index.has(command)) index.set(command, code);
  }
  return index;
}
