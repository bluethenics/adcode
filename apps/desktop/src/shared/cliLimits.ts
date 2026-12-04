/**
 * What is left of a Claude Code or Codex plan, for each signed-in account.
 *
 * The usage limits of a subscription live with Anthropic and OpenAI, not on this computer: the
 * history files only say what was used. Claude Code's own `/usage` and Codex's `/status` ask the
 * provider with the account's sign-in, and so does ADCode (`main/cliLimits.ts`) - the same
 * request, to the same place, from this computer, and nowhere else. The person turned this on
 * knowingly on 2026-12-04 ("read live limits").
 *
 * This file is the pure part: the answers in, the view out. Fields the provider did not send are
 * missing in the view, never filled in; a shape this does not recognise reads as unavailable.
 * No I/O, safe for the renderer.
 */
import { limitWindowLabel } from "./cliUsage.ts";

export type CliLimitsStatus =
  /** Figures straight from the provider. */
  | "ok"
  /** Not signed in to this account. */
  | "signed-out"
  /** Signed in with an API key: billed per token, no plan limits. */
  | "api-key"
  /** The saved sign-in has run out; running the CLI once renews it. */
  | "expired"
  /** The sign-in is kept where ADCode cannot read it (the macOS keychain). */
  | "unreadable"
  /** The provider refused or did not answer; `message` says how. */
  | "error";

export interface CliLimitBar {
  /** "5-hour", "Weekly", "Weekly (Opus)". */
  readonly label: string;
  /** 0-100, as the provider sent it. */
  readonly usedPercent: number;
  /** Epoch ms, or null when the provider did not say. */
  readonly resetsAt: number | null;
}

export interface CliAccountLimits {
  /** `<cli>:<account id>`, as `cliAccountKey` writes it. */
  readonly account: string;
  readonly cli: "claude" | "codex";
  readonly status: CliLimitsStatus;
  readonly bars: readonly CliLimitBar[];
  /** The plan the provider named in its answer ("plus", "pro"), when it did. */
  readonly plan: string | null;
  /** Pay-as-you-go beyond the plan: Claude's extra usage, Codex's credits. */
  readonly extra: string | null;
  /** True when the provider says a limit is reached right now. */
  readonly limited: boolean;
  readonly message: string;
  /** When ADCode asked (ms). */
  readonly checkedAt: number;
}

export const cliAccountKey = (cli: string, id: string): string => `${cli}:${id}`;

const record = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value)) ? Number(value) : null);
const percent = (value: number): number => Math.max(0, Math.min(100, Math.round(value * 10) / 10));

function epochMs(value: unknown): number | null {
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  const number = finite(value);
  if (number === null || number <= 0) return null;
  // Seconds or milliseconds, by size.
  return number < 1e12 ? Math.round(number * 1000) : Math.round(number);
}

/** The pieces of a Claude Code sign-in file (`.credentials.json`) that the request needs. */
export function claudeAccessToken(credentials: unknown, now: number): { token: string } | { status: CliLimitsStatus; message: string } {
  const oauth = record(record(credentials)?.["claudeAiOauth"]);
  const token = oauth?.["accessToken"];
  if (oauth === null || typeof token !== "string" || token.length < 20) {
    return { status: "signed-out", message: "No Claude subscription sign-in in this account's folder." };
  }
  const expires = epochMs(oauth["expiresAt"]);
  if (expires !== null && expires <= now) {
    return { status: "expired", message: "The saved sign-in has expired. Run Claude Code once with this account and it renews itself." };
  }
  return { token };
}

/** The pieces of a Codex sign-in file (`auth.json`) that the request needs. */
export function codexAccessToken(auth: unknown): { token: string; accountId: string | null } | { status: CliLimitsStatus; message: string } {
  const file = record(auth);
  const tokens = record(file?.["tokens"]);
  const token = tokens?.["access_token"];
  if (typeof token === "string" && token.length >= 20) {
    const accountId = tokens?.["account_id"];
    return { token, accountId: typeof accountId === "string" && accountId.length > 0 ? accountId : null };
  }
  if (typeof file?.["OPENAI_API_KEY"] === "string" && file["OPENAI_API_KEY"] !== "") {
    return { status: "api-key", message: "Signed in with an API key: billed per token, with no plan limits." };
  }
  return { status: "signed-out", message: "No ChatGPT sign-in in this account's folder." };
}

const CLAUDE_WINDOWS: readonly (readonly [string, string])[] = [
  ["five_hour", "5-hour"],
  ["seven_day", "Weekly"],
  ["seven_day_opus", "Weekly (Opus)"],
  ["seven_day_sonnet", "Weekly (Sonnet)"],
  ["seven_day_oauth_apps", "Weekly (apps)"],
];

/** Anthropic's usage answer (`/api/oauth/usage`). Null when it is not the expected shape. */
export function parseClaudeLimits(body: unknown): Pick<CliAccountLimits, "bars" | "extra" | "limited"> | null {
  const answer = record(body);
  if (answer === null) return null;
  const bars: CliLimitBar[] = [];
  for (const [key, label] of CLAUDE_WINDOWS) {
    const window = record(answer[key]);
    const used = finite(window?.["utilization"]);
    if (window === null || used === null) continue;
    bars.push({ label, usedPercent: percent(used), resetsAt: epochMs(window["resets_at"]) });
  }
  const extraUsage = record(answer["extra_usage"]);
  let extra: string | null = null;
  if (extraUsage !== null && extraUsage["is_enabled"] === true) {
    const used = finite(extraUsage["utilization"]);
    extra = used === null ? "Extra usage is on" : `Extra usage: ${String(percent(used))}% of the monthly limit`;
  }
  if (bars.length === 0 && extra === null) return null;
  return { bars, extra, limited: bars.some((bar) => bar.usedPercent >= 100) };
}

/** OpenAI's usage answer for a ChatGPT sign-in (`/backend-api/wham/usage`). Null when unrecognised. */
export function parseCodexLimits(body: unknown): Pick<CliAccountLimits, "bars" | "extra" | "limited" | "plan"> | null {
  const answer = record(body);
  const limits = record(answer?.["rate_limit"]);
  if (answer === null || limits === null) return null;
  const bars: CliLimitBar[] = [];
  for (const key of ["primary_window", "secondary_window"]) {
    const window = record(limits[key]);
    const used = finite(window?.["used_percent"]);
    if (window === null || used === null) continue;
    const seconds = finite(window["limit_window_seconds"]);
    const after = finite(window["reset_after_seconds"]);
    const resetsAt = epochMs(window["reset_at"]) ?? (after === null ? null : Date.now() + after * 1000);
    bars.push({ label: seconds === null ? (key === "primary_window" ? "Short window" : "Long window") : limitWindowLabel(Math.round(seconds / 60)), usedPercent: percent(used), resetsAt });
  }
  const credits = record(answer["credits"]);
  let extra: string | null = null;
  if (credits !== null) {
    if (credits["unlimited"] === true) extra = "Unlimited credits";
    else if (credits["has_credits"] === true) {
      const balance = finite(credits["balance"]);
      extra = balance === null ? "Has credits" : `${balance.toLocaleString("en-US", { maximumFractionDigits: 2 })} credits left`;
    }
  }
  if (bars.length === 0 && extra === null) return null;
  const plan = typeof answer["plan_type"] === "string" && answer["plan_type"] !== "" ? answer["plan_type"] : null;
  return { bars, extra, plan, limited: limits["limit_reached"] === true || limits["allowed"] === false };
}

/** "2 h 10 min", "45 min", "3 days": how long until a window resets. */
export function resetsIn(resetsAt: number | null, now: number): string | null {
  if (resetsAt === null) return null;
  const minutes = Math.max(0, Math.round((resetsAt - now) / 60_000));
  if (minutes < 1) return "any moment";
  if (minutes < 60) return `${String(minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return minutes % 60 === 0 ? `${String(hours)} h` : `${String(hours)} h ${String(minutes % 60)} min`;
  return `${String(Math.round(hours / 24))} days`;
}

/** The one line a compact place (a card, the composer) says about an account's limits. */
export function limitsHeadline(limits: CliAccountLimits | undefined, now: number): string | null {
  if (limits === undefined) return null;
  if (limits.status !== "ok") return limits.message;
  const tightest = [...limits.bars].sort((a, b) => b.usedPercent - a.usedPercent)[0];
  if (tightest === undefined) return limits.extra;
  const left = Math.max(0, Math.round(100 - tightest.usedPercent));
  const reset = resetsIn(tightest.resetsAt, now);
  return `${String(left)}% left of the ${tightest.label.toLowerCase()} limit${reset === null ? "" : `, resets in ${reset}`}`;
}
