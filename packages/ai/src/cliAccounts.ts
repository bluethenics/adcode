/**
 * More than one account for Claude Code and Codex.
 *
 * Both CLIs keep everything about a sign-in - credentials, settings, history - in one folder,
 * and both let that folder be moved: Claude Code with `CLAUDE_CONFIG_DIR`, Codex with
 * `CODEX_HOME`. An ADCode account is nothing more than such a folder with a name. Running the
 * CLI with the variable set is the same CLI signed in to that account, so switching accounts
 * never copies, edits or even reads a token.
 *
 * What the account screen shows - email, plan - is read from the files the CLI itself wrote,
 * field by field, and only the fields named below. Anything missing is reported missing, never
 * filled in: a plan the CLI did not record is "not recorded", not a guess.
 *
 * Pure: no Node. The desktop reads the files and passes their parsed JSON in.
 */

/** The CLIs whose sign-in lives in a folder that can be moved. */
export const CLI_ACCOUNT_AGENTS = ["claude", "codex"] as const;
export type CliAccountAgent = (typeof CLI_ACCOUNT_AGENTS)[number];

/** The account that is the CLI's own folder, as it is without ADCode. Always present. */
export const DEFAULT_CLI_ACCOUNT = "default";

/** The variable that moves each CLI's folder. */
export const CLI_ACCOUNT_ENV: Readonly<Record<CliAccountAgent, string>> = { claude: "CLAUDE_CONFIG_DIR", codex: "CODEX_HOME" };

export interface CliAccountRecord {
  readonly id: string;
  readonly cli: CliAccountAgent;
  /** The person's name for it: "Work", "Personal". */
  readonly label: string;
  /** Absolute folder; empty for the default account. */
  readonly home: string;
}

export interface CliAccountsFile {
  readonly accounts: readonly CliAccountRecord[];
  /** The account each CLI runs as; missing means the default. */
  readonly active: Readonly<Partial<Record<CliAccountAgent, string>>>;
}

export const EMPTY_CLI_ACCOUNTS: CliAccountsFile = { accounts: [], active: {} };

const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
export const MAX_CLI_ACCOUNTS = 12;

export function isCliAccountAgent(value: unknown): value is CliAccountAgent {
  return value === "claude" || value === "codex";
}

/** A label as it is kept: one line, trimmed, at most 40 characters. Empty when nothing usable is left. */
export function cleanAccountLabel(value: unknown): string {
  return typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) : "";
}

/** The accounts file, with anything malformed dropped rather than trusted. */
export function parseCliAccountsFile(value: unknown): CliAccountsFile {
  if (value === null || typeof value !== "object") return EMPTY_CLI_ACCOUNTS;
  const raw = value as { accounts?: unknown; active?: unknown };
  const accounts: CliAccountRecord[] = [];
  const seen = new Set<string>();
  for (const item of Array.isArray(raw.accounts) ? raw.accounts : []) {
    if (item === null || typeof item !== "object") continue;
    const { id, cli, label, home } = item as Record<string, unknown>;
    if (typeof id !== "string" || !ID.test(id) || id === DEFAULT_CLI_ACCOUNT || seen.has(id)) continue;
    if (!isCliAccountAgent(cli) || typeof home !== "string" || home.trim() === "" || home.length > 1024) continue;
    const name = cleanAccountLabel(label);
    if (name === "") continue;
    seen.add(id);
    accounts.push({ id, cli, label: name, home });
    if (accounts.length >= MAX_CLI_ACCOUNTS * CLI_ACCOUNT_AGENTS.length) break;
  }
  const active: Partial<Record<CliAccountAgent, string>> = {};
  const rawActive = raw.active !== null && typeof raw.active === "object" ? (raw.active as Record<string, unknown>) : {};
  for (const cli of CLI_ACCOUNT_AGENTS) {
    const id = rawActive[cli];
    if (typeof id === "string" && accounts.some((account) => account.id === id && account.cli === cli)) active[cli] = id;
  }
  return { accounts, active };
}

/** The record a CLI runs as now; null for the default account. */
export function activeCliAccount(file: CliAccountsFile, cli: CliAccountAgent): CliAccountRecord | null {
  const id = file.active[cli];
  return id === undefined ? null : file.accounts.find((account) => account.id === id && account.cli === cli) ?? null;
}

/** The environment that makes the CLI run as this account. Nothing for the default. */
export function cliAccountEnv(cli: CliAccountAgent, account: CliAccountRecord | null): Record<string, string> {
  return account === null || account.home === "" ? {} : { [CLI_ACCOUNT_ENV[cli]]: account.home };
}

/**
 * What the account screen may say about one sign-in. Every field is copied from the CLI's own
 * files or is null; `sources` names the files that were read.
 */
export interface CliAccountIdentity {
  /** The CLI has a sign-in in this folder (a subscription login or a saved API key). */
  readonly signedIn: boolean;
  readonly method: "subscription" | "api-key" | null;
  readonly email: string | null;
  readonly name: string | null;
  readonly organization: string | null;
  /** The plan exactly as the CLI recorded it ("pro", "max", "plus", "free"), or null. */
  readonly plan: string | null;
  /** When the plan runs to, as the CLI recorded it (ISO date), or null. */
  readonly planUntil: string | null;
}

const NOBODY: CliAccountIdentity = { signedIn: false, method: null, email: null, name: null, organization: null, plan: null, planUntil: null };

function text(value: unknown, max = 200): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim().slice(0, max) : null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

/**
 * Claude Code: `.claude.json` (`oauthAccount`, `primaryApiKey`) and `.credentials.json`
 * (`claudeAiOauth.subscriptionType`). On macOS the credentials are in the keychain, so the plan
 * is then not on disk and stays null.
 */
export function claudeIdentity(config: unknown, credentials: unknown): CliAccountIdentity {
  const account = record(record(config)?.["oauthAccount"]);
  const oauth = record(record(credentials)?.["claudeAiOauth"]);
  const apiKey = text(record(config)?.["primaryApiKey"], 4096) !== null;
  const subscribed = account !== null && text(account["emailAddress"]) !== null || (oauth !== null && text(oauth["accessToken"], 100_000) !== null);
  if (!subscribed && !apiKey) return NOBODY;
  return {
    signedIn: true,
    method: subscribed ? "subscription" : "api-key",
    email: account === null ? null : text(account["emailAddress"]),
    name: account === null ? null : text(account["displayName"]) ?? text(account["fullName"]),
    organization: account === null ? null : text(account["organizationName"]),
    plan: oauth === null ? null : text(oauth["subscriptionType"], 40),
    planUntil: null,
  };
}

/** The claims of a JWT, unverified: a sign-in the CLI saved on this computer, read for display only. */
export function jwtClaims(token: unknown): Record<string, unknown> | null {
  if (typeof token !== "string") return null;
  const part = token.split(".")[1];
  if (part === undefined || !/^[A-Za-z0-9_-]+$/.test(part)) return null;
  try {
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(part.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    return record(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

/**
 * Codex: `auth.json` - `auth_mode`, `OPENAI_API_KEY`, and the ID token's `email` and
 * `https://api.openai.com/auth` claims (`chatgpt_plan_type`, `chatgpt_subscription_active_until`).
 */
export function codexIdentity(auth: unknown): CliAccountIdentity {
  const file = record(auth);
  if (file === null) return NOBODY;
  const claims = jwtClaims(record(file["tokens"])?.["id_token"]);
  const openai = record(claims?.["https://api.openai.com/auth"]);
  const apiKey = text(file["OPENAI_API_KEY"], 4096) !== null;
  const mode = text(file["auth_mode"], 40);
  const subscribed = claims !== null && mode !== "apikey";
  if (!subscribed && !apiKey) return NOBODY;
  const until = text(openai?.["chatgpt_subscription_active_until"], 40);
  return {
    signedIn: true,
    method: subscribed ? "subscription" : "api-key",
    email: subscribed ? text(claims?.["email"]) : null,
    name: subscribed ? text(claims?.["name"]) : null,
    organization: null,
    plan: subscribed ? text(openai?.["chatgpt_plan_type"], 40) : null,
    planUntil: until !== null && !Number.isNaN(Date.parse(until)) ? until : null,
  };
}

/** "pro" -> "Pro", "max_20x" -> "Max 20x": the CLI's word, capitalised, nothing added. */
export function planLabel(plan: string | null): string | null {
  if (plan === null) return null;
  const words = plan.replace(/[_-]+/g, " ").trim();
  return words === "" ? null : words.charAt(0).toUpperCase() + words.slice(1);
}
