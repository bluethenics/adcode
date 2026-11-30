import { apiOrigin } from "../account.ts";

/**
 * Included AI's allowance for the signed-in account: the session and weekly credit windows,
 * and the USD wallet paid models draw on. The same `/v1/ai/tagflow/usage` the desktop's usage
 * card reads, so the terminal and the app never disagree about what is left.
 */

export interface CreditWindow {
  readonly limit: number;
  readonly used: number;
  readonly remaining: number;
  readonly resetsAt: number | null;
}

export interface IncludedUsage {
  readonly unlimited: boolean;
  readonly session: CreditWindow | null;
  readonly weekly: CreditWindow | null;
  readonly walletMicros: number | null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function windowOf(value: unknown): CreditWindow | null {
  const entry = record(value);
  if (typeof entry["limit"] !== "number" || typeof entry["remaining"] !== "number") return null;
  return {
    limit: entry["limit"],
    used: typeof entry["used"] === "number" ? entry["used"] : 0,
    remaining: entry["remaining"],
    resetsAt: typeof entry["resetsAt"] === "number" ? entry["resetsAt"] : null,
  };
}

export function parseUsage(body: unknown): IncludedUsage {
  const root = record(body);
  const credits = record(root["credits"]);
  const wallet = record(root["wallet"]);
  return {
    unlimited: root["unlimited"] === true,
    session: windowOf(credits["session"]),
    weekly: windowOf(credits["weekly"]),
    walletMicros: typeof wallet["availableMicros"] === "number" ? wallet["availableMicros"] : null,
  };
}

export async function fetchIncludedUsage(token: string | null, timeoutMs = 8_000): Promise<IncludedUsage | null> {
  if (token === null) return null;
  try {
    const response = await fetch(`${apiOrigin()}/v1/ai/tagflow/usage`, {
      headers: { authorization: `Bearer ${token}`, "x-adcode-ai-source": "cli" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    return parseUsage(await response.json());
  } catch {
    return null;
  }
}

/** One line for the sidebar: "412 of 580 credits this session". */
export function usageLine(usage: IncludedUsage | null): string | null {
  if (usage === null) return null;
  if (usage.unlimited) return "Included AI: unlimited right now";
  const window = usage.session ?? usage.weekly;
  if (window === null) return null;
  return `${Math.floor(window.remaining).toLocaleString("en-US")} of ${window.limit.toLocaleString("en-US")} credits left`;
}
