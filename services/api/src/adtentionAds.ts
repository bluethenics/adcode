/**
 * ADtention sponsor lines (2026-11-29): one line of plain text in the chat's working row while
 * the assistant answers - a wait state, which is what ADtention sells.
 *
 * What shapes this file:
 *
 * - **Nothing from the conversation reaches ADtention.** The app picks one of ADtention's six
 *   categories on the person's own machine with the SDK's `classify()` and `classifyFiles()`
 *   (apps/desktop/src/main/adtentionAds.ts) and sends only that word here. ADtention receives the
 *   publisher id, the category and a nonce: no prompt, no file, no account id.
 * - **The publisher id stays on the server.** ADtention calls it public, but it is kept a Worker
 *   secret like Gravity's key (`wrangler secret put ADTENTION_PUBLISHER_ID`), and the client is
 *   `serveOnly`, so this code can never create an ADtention account.
 * - **Test mode never calls ADtention.** There is no test key, so every real serve is a live,
 *   billable impression - and staff looking at their own ads is the traffic that got ADCode's
 *   Zeekend account suspended (25 Nov 2026). While `ADTENTION_LIVE` is false an administrator
 *   gets a fixed line marked as a test, with no link, to see how it looks; everyone else gets
 *   nothing. Going live is a deliberate change to the constant after the owner's yes.
 * - **Only a fresh serve is shown.** ADtention counts an impression when it serves a line, so a
 *   line is passed on only when ADtention made a new impression for it (`dedup` false), never a
 *   cached or replayed one that the advertiser's numbers would not show. The SDK's `SponsorSlot`
 *   hands out cached lines inside its dwell window, which is why the low-level client is used.
 * - **No `subject`.** ADtention ignores it until it approves multi-tenant mode for ADCode, so it
 *   is not sent. Until then every ADCode user shares one account-wide 15-second window and most
 *   serves are unbilled; fill is honestly low, and the admin panel says so.
 */
import { AdtentionClient, AdtentionError, isCategory, type Category, type ServeResult } from "@adtention/sdk";

/** Test lines only. Set to true only with the owner's yes, once ADtention has approved ADCode. */
export const ADTENTION_LIVE = false;

/** Where a line can show: the chat's working row, in the desktop app or the web version. */
export const ADTENTION_SURFACES = ["desktop", "web"] as const;
export type AdtentionSurface = (typeof ADTENTION_SURFACES)[number];

/** Lines per account per minute. ADtention bills at most one per 15 s, so four is all a person could use. */
export const ADTENTION_REQUESTS_PER_MINUTE = 4;
/** ADtention's answer usually takes well under a second; a slow one is left out. */
export const ADTENTION_TIMEOUT_MS = 4_000;
/** The longest line passed on: one line in a status row. */
const MAX_TEXT_CHARS = 180;

/** What the app is shown in test mode, to administrators only. No link: nothing to click. */
export const ADTENTION_TEST_TEXT = "ADtention test line - no real ad is served yet";

export interface AdtentionLineInput {
  readonly surface: AdtentionSurface;
  readonly category: Category;
}

/** The app's request, or null when it is not one. An unknown category becomes `general`. */
export function parseAdtentionLineInput(raw: unknown): AdtentionLineInput | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const body = raw as Record<string, unknown>;
  const surface = body["surface"];
  if (!(ADTENTION_SURFACES as readonly unknown[]).includes(surface)) return null;
  const category = body["category"];
  return { surface: surface as AdtentionSurface, category: isCategory(category) ? category : "general" };
}

/** The line the app shows: plain text, an https link through ADtention's click tracking, or none. */
export interface AdtentionLine {
  readonly text: string;
  readonly clickUrl: string | null;
  /** ADtention's impression id, `imp_…`: the line's identity for the admin's counts. */
  readonly impressionId: string;
  readonly test: boolean;
}

/** One served line as the app may show it, or null: no text, an odd id, or a link that is not https. */
export function safeAdtentionLine(served: Pick<ServeResult, "text" | "clickUrl" | "impressionId" | "dedup">): AdtentionLine | null {
  if (served.dedup) return null;
  const text = typeof served.text === "string" ? served.text.replace(/\s+/g, " ").trim() : "";
  if (text === "") return null;
  if (typeof served.impressionId !== "string" || !/^[A-Za-z0-9_-]{4,52}$/.test(served.impressionId)) return null;
  const clickUrl = typeof served.clickUrl === "string" && served.clickUrl.startsWith("https://") && served.clickUrl.length <= 2_000 ? served.clickUrl : null;
  return { text: text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS - 1).trimEnd()}…` : text, clickUrl, impressionId: served.impressionId, test: false };
}

/** The admin's count of a served line (networkImpressions.ts): `slot_adt_` and ADtention's impression id. */
export const ADTENTION_CARD_PREFIX = "slot_adt_";
export const adtentionCardId = (impressionId: string): string => `${ADTENTION_CARD_PREFIX}${impressionId}`.slice(0, 69);

export interface AdtentionDeps {
  /** The Worker secret. Absent: ADtention is not set up, and every request is answered "no line". */
  readonly publisherId: () => string | undefined;
  /** `ADTENTION_LIVE`, replaced in tests. */
  readonly live?: boolean;
  /** The SDK's fetch, replaced in tests. */
  readonly fetch?: typeof fetch;
}

export interface AdtentionOutcome {
  readonly line: AdtentionLine | null;
  /** For the log only: `test`, `served`, `off`, `no-inventory`, or ADtention's error code. */
  readonly status: string;
}

/** Asks ADtention for one line. Never throws: anything that goes wrong is "no line". */
export async function requestAdtentionLine(deps: AdtentionDeps, input: AdtentionLineInput, who: { readonly isAdmin: boolean }): Promise<AdtentionOutcome> {
  if (!(deps.live ?? ADTENTION_LIVE)) {
    return who.isAdmin
      ? { line: { text: ADTENTION_TEST_TEXT, clickUrl: null, impressionId: "imp_test", test: true }, status: "test" }
      : { line: null, status: "test" };
  }
  const publisherId = deps.publisherId()?.trim();
  if (publisherId === undefined || publisherId === "") return { line: null, status: "off" };
  try {
    const client = new AdtentionClient({ publisherId, serveOnly: true, timeoutMs: ADTENTION_TIMEOUT_MS, ...(deps.fetch === undefined ? {} : { fetch: deps.fetch }) });
    const line = safeAdtentionLine(await client.serve({ category: input.category }));
    return { line, status: line === null ? "unusable" : "served" };
  } catch (error) {
    if (error instanceof AdtentionError) return { line: null, status: error.isNoInventory ? "no-inventory" : error.code };
    return { line: null, status: "error" };
  }
}

/** What the admin panel shows about ADtention: whether it is live and set up, and that subjects are ignored. */
export interface AdtentionStatus {
  readonly live: boolean;
  /** The publisher id is set as a Worker secret. */
  readonly configured: boolean;
  /**
   * Whether ADtention has approved multi-tenant mode for ADCode, so each person gets their own
   * 15-second window. False until it does: every ADCode user shares one window, and most serves
   * earn nothing.
   */
  readonly subjectIsolation: boolean;
}
export const adtentionStatus = (configured: boolean, live = ADTENTION_LIVE): AdtentionStatus => ({ live, configured, subjectIsolation: false });
