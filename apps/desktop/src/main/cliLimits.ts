/**
 * Live plan limits for every Claude Code and Codex account (`shared/cliLimits.ts` says what and
 * why). For each account this reads the sign-in the CLI saved in that account's folder and asks
 * the provider for that account's usage - the request the CLI's own `/usage` makes:
 *
 *   - Claude Code: GET https://api.anthropic.com/api/oauth/usage with the subscription token
 *     from `<folder>/.credentials.json`.
 *   - Codex:       GET https://chatgpt.com/backend-api/wham/usage with the ChatGPT token from
 *     `<folder>/auth.json`.
 *
 * The token is read, sent to its own provider, and dropped: it is never kept, logged, shown,
 * sent anywhere else or handed to the window. A token that has run out is not renewed here -
 * renewing rotates it and could sign the CLI out - so the view says to run the CLI once instead.
 *
 * Answers are kept a minute per account, so opening several places at once asks once.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  claudeAccessToken, cliAccountKey, codexAccessToken, parseClaudeLimits, parseCodexLimits,
  type CliAccountLimits, type CliLimitsStatus,
} from "../shared/cliLimits.ts";
import { cliAccountHomes } from "./cliAccounts.ts";

const FRESH_MS = 60_000;
const TIMEOUT_MS = 12_000;
const CLAUDE_USAGE_URL = "https://api.anthropic.com/api/oauth/usage";
const CODEX_USAGE_URL = "https://chatgpt.com/backend-api/wham/usage";

const answers = new Map<string, CliAccountLimits>();
const asking = new Map<string, Promise<CliAccountLimits>>();

async function readJson(path: string): Promise<unknown> {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return null; }
}

function view(account: string, cli: "claude" | "codex", status: CliLimitsStatus, message: string, extra: Partial<CliAccountLimits> = {}): CliAccountLimits {
  return { account, cli, status, bars: [], plan: null, extra: null, limited: false, message, checkedAt: Date.now(), ...extra };
}

/** What a refused request means, in words; never the response body (it can echo the token). */
function refused(status: number, provider: string): string {
  if (status === 401 || status === 403) return `${provider} did not accept the saved sign-in. Sign in again to this account.`;
  if (status === 429) return `${provider} is asking ADCode to slow down. Try again in a minute.`;
  return `${provider} answered ${String(status)}. Try again later.`;
}

async function ask(url: string, headers: Record<string, string>): Promise<{ ok: true; body: unknown } | { ok: false; status: number | null }> {
  try {
    const response = await fetch(url, { headers: { accept: "application/json", "user-agent": "ADCode", ...headers }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, body: await response.json() as unknown };
  } catch {
    return { ok: false, status: null };
  }
}

async function claudeLimits(account: string, home: string): Promise<CliAccountLimits> {
  if (process.platform === "darwin") {
    const file = await readJson(join(home, ".credentials.json"));
    if (file === null) return view(account, "claude", "unreadable", "On a Mac, Claude Code keeps its sign-in in the keychain, where ADCode does not read. Run /usage in Claude Code to see the limits.");
  }
  const token = claudeAccessToken(await readJson(join(home, ".credentials.json")), Date.now());
  if (!("token" in token)) return view(account, "claude", token.status, token.message);
  const answer = await ask(CLAUDE_USAGE_URL, { authorization: `Bearer ${token.token}`, "anthropic-beta": "oauth-2025-04-20" });
  if (!answer.ok) return view(account, "claude", "error", answer.status === null ? "Could not reach Anthropic. Check the connection." : refused(answer.status, "Anthropic"));
  const parsed = parseClaudeLimits(answer.body);
  if (parsed === null) return view(account, "claude", "error", "Anthropic answered in a form ADCode does not know yet, so nothing is shown rather than a guess.");
  return view(account, "claude", "ok", "", parsed);
}

async function codexLimits(account: string, home: string): Promise<CliAccountLimits> {
  const token = codexAccessToken(await readJson(join(home, "auth.json")));
  if (!("token" in token)) return view(account, "codex", token.status, token.message);
  const answer = await ask(CODEX_USAGE_URL, { authorization: `Bearer ${token.token}`, ...(token.accountId === null ? {} : { "chatgpt-account-id": token.accountId }) });
  if (!answer.ok) return view(account, "codex", "error", answer.status === null ? "Could not reach OpenAI. Check the connection." : refused(answer.status, "OpenAI"));
  const parsed = parseCodexLimits(answer.body);
  if (parsed === null) return view(account, "codex", "error", "OpenAI answered in a form ADCode does not know yet, so nothing is shown rather than a guess.");
  return view(account, "codex", "ok", "", parsed);
}

/** Every account's limits. `refresh` asks again even within the minute. */
export async function readCliLimits(refresh?: unknown): Promise<CliAccountLimits[]> {
  const now = Date.now();
  return Promise.all(cliAccountHomes().map(({ cli, id, home }) => {
    const key = cliAccountKey(cli, id);
    const known = answers.get(key);
    if (refresh !== true && known !== undefined && now - known.checkedAt < FRESH_MS) return known;
    let pending = asking.get(key);
    if (pending === undefined) {
      pending = (cli === "claude" ? claudeLimits(key, home) : codexLimits(key, home))
        .then((answer) => { answers.set(key, answer); return answer; })
        .finally(() => asking.delete(key));
      asking.set(key, pending);
    }
    return pending;
  }));
}
