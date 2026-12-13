/**
 * Product analytics from ADCode 3.x: the events the app's server (T3 Code's AnalyticsService)
 * sends in PostHog's batch shape to `/v1/product/batch/`.
 *
 * Only closed metadata ever arrives (the app never attaches prompts, code, paths, account ids or
 * user-named instances), and this side keeps less still: daily totals per event, provider,
 * model and one detail, plus which hashed install ids were active on a day, so the admin page
 * can count people without knowing who they are. Unknown events are dropped, not refused, so an
 * app newer than this service never has its batches rejected.
 */

/** Public, like a PostHog project key: it only tells ADCode's batches from stray traffic. */
export const PRODUCT_EVENTS_KEY = "adcode-app";
export const PRODUCT_LIMITS = { events: 200, daysBack: 3, tokens: 1e10, durationMs: 7 * 86_400_000 } as const;

export const PRODUCT_EVENTS = [
  "server.boot.heartbeat",
  "client.turn.requested",
  "client.thread.started",
  "provider.request.completed",
  "mcp.tool.invoked",
  "mcp.delegated_task.finished",
  "feature.used",
] as const;
export type ProductEvent = (typeof PRODUCT_EVENTS)[number];
const KNOWN = new Set<string>(PRODUCT_EVENTS);

export interface ProductUsageRow {
  readonly day: string;
  readonly event: ProductEvent;
  readonly provider: string;
  readonly model: string;
  readonly detail: string;
  readonly surface: string;
  readonly count: number;
  readonly failures: number;
  readonly inputTokens: number;
  readonly cachedInputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly durationMs: number;
}

export interface ProductInstallRow {
  readonly day: string;
  readonly installId: string;
  readonly platform: string;
  readonly appVersion: string;
}

export interface ProductBatch {
  /** Same for a batch the app retries, so a retry after a lost answer is not counted twice. */
  readonly key: string;
  readonly rows: readonly ProductUsageRow[];
  readonly installs: readonly ProductInstallRow[];
  readonly installProviders: readonly { readonly day: string; readonly provider: string; readonly installId: string }[];
}

export interface ProductInstallStats {
  readonly unique: number;
  readonly daily: readonly { readonly day: string; readonly installs: number }[];
  readonly byPlatform: readonly { readonly name: string; readonly installs: number }[];
  readonly byVersion: readonly { readonly name: string; readonly installs: number }[];
  readonly byProvider: readonly { readonly name: string; readonly installs: number }[];
}

export interface ProductAnalyticsStore {
  /** False when this batch was already recorded. */
  record(batch: ProductBatch): Promise<boolean>;
  readUsage(startDay: string, endDay: string): Promise<ProductUsageRow[]>;
  readInstalls(startDay: string, endDay: string): Promise<ProductInstallStats>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTALL_ID = /^[0-9a-f]{16,128}$/i;
// No spaces: catalog ids, tool names and versions never need one, and free text always does.
const DIMENSION = /^[A-Za-z0-9][A-Za-z0-9._:/+@()-]{0,79}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const dim = (value: unknown): string => (typeof value === "string" && DIMENSION.test(value) ? value : "");
const count = (value: unknown, max: number): number =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.min(Math.round(value), max) : 0;

/** One event's contribution, or null for an event this service does not keep. */
function contribution(event: ProductEvent, p: Record<string, unknown>) {
  const base = { provider: "", model: "", detail: "", surface: dim(p["surface"]), failures: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, durationMs: 0 };
  const tokens = PRODUCT_LIMITS.tokens;
  switch (event) {
    case "server.boot.heartbeat":
    case "client.turn.requested":
      return base;
    case "client.thread.started":
      return { ...base, detail: dim(p["workspaceStrategy"]) };
    case "provider.request.completed": {
      const status = dim(p["terminalStatus"]);
      return {
        ...base,
        provider: dim(p["provider"]) || "unknown",
        model: dim(p["observedModel"]) || dim(p["model"]),
        detail: dim(p["requestKind"]),
        failures: status === "failed" || status === "error" ? 1 : 0,
        inputTokens: count(p["inputTokens"], tokens) + count(p["childInputTokens"], tokens),
        cachedInputTokens: count(p["cachedInputTokens"], tokens),
        outputTokens: count(p["outputTokens"], tokens) + count(p["childOutputTokens"], tokens),
        reasoningTokens: count(p["reasoningTokens"], tokens),
        durationMs: count(p["durationMs"], PRODUCT_LIMITS.durationMs),
      };
    }
    case "mcp.tool.invoked":
      return {
        ...base,
        provider: dim(p["callerProvider"]),
        model: dim(p["callerModel"]),
        detail: dim(p["tool"]) || "unknown",
        failures: p["outcome"] === "ok" ? 0 : 1,
        durationMs: count(p["durationMs"], PRODUCT_LIMITS.durationMs),
      };
    case "mcp.delegated_task.finished":
      return { ...base, provider: dim(p["provider"]) || dim(p["targetProvider"]), detail: dim(p["status"]) || dim(p["outcome"]) };
    case "feature.used": {
      const feature = dim(p["feature"]);
      if (feature === "") return null;
      const variant = dim(p["variant"]);
      return { ...base, detail: variant === "" ? feature : `${feature}:${variant}`.slice(0, 80) };
    }
  }
}

/** A batch as the app sends it, reduced to what is kept, or null when it is not one of ours. */
export function parseProductBatch(raw: unknown, now: number): ProductBatch | null {
  if (!isRecord(raw) || raw["api_key"] !== PRODUCT_EVENTS_KEY) return null;
  const batch = raw["batch"];
  if (!Array.isArray(batch) || batch.length === 0 || batch.length > PRODUCT_LIMITS.events) return null;
  const rows = new Map<string, { -readonly [K in keyof ProductUsageRow]: ProductUsageRow[K] }>();
  const installs = new Map<string, ProductInstallRow>();
  const installProviders = new Map<string, { day: string; provider: string; installId: string }>();
  const uuids: string[] = [];
  for (const item of batch) {
    if (!isRecord(item) || typeof item["uuid"] !== "string" || !UUID.test(item["uuid"])) return null;
    uuids.push(item["uuid"].toLowerCase());
    const name = item["event"];
    const properties = isRecord(item["properties"]) ? item["properties"] : {};
    const at = typeof item["timestamp"] === "string" ? Date.parse(item["timestamp"]) : Number.NaN;
    if (!Number.isFinite(at) || at > now + 5 * 60_000 || now - at > PRODUCT_LIMITS.daysBack * 86_400_000) continue;
    if (typeof name !== "string" || !KNOWN.has(name)) continue;
    const event = name as ProductEvent;
    const part = contribution(event, properties);
    if (part === null) continue;
    const day = new Date(at).toISOString().slice(0, 10);
    const key = [day, event, part.provider, part.model, part.detail, part.surface].join("\u0000");
    const row = rows.get(key) ?? { day, event, provider: part.provider, model: part.model, detail: part.detail, surface: part.surface, count: 0, failures: 0, inputTokens: 0, cachedInputTokens: 0, outputTokens: 0, reasoningTokens: 0, durationMs: 0 };
    row.count += 1;
    row.failures += part.failures;
    row.inputTokens += part.inputTokens;
    row.cachedInputTokens += part.cachedInputTokens;
    row.outputTokens += part.outputTokens;
    row.reasoningTokens += part.reasoningTokens;
    row.durationMs += part.durationMs;
    rows.set(key, row);
    const installId = typeof properties["installId"] === "string" && INSTALL_ID.test(properties["installId"]) ? properties["installId"].toLowerCase() : "";
    if (installId === "") continue;
    installs.set(`${day}:${installId}`, {
      day,
      installId,
      platform: dim(properties["serverOs"]) || dim(properties["platform"]),
      appVersion: dim(properties["serverAppVersion"]) || dim(properties["t3CodeVersion"]),
    });
    if (event === "provider.request.completed") installProviders.set(`${day}:${part.provider}:${installId}`, { day, provider: part.provider, installId });
  }
  return { key: `${uuids[0]}:${uuids[uuids.length - 1]}:${uuids.length}`, rows: [...rows.values()], installs: [...installs.values()], installProviders: [...installProviders.values()] };
}

/** The install id a batch belongs to, for per-install rate limits (null for an anonymous one). */
export function batchInstall(batch: ProductBatch): string | null {
  return batch.installs[0]?.installId ?? null;
}

export interface ProductProviderRow {
  readonly provider: string;
  readonly requests: number;
  /** Percent of all requests in the range. */
  readonly share: number;
  readonly installs: number;
  readonly failureRate: number;
  readonly inputTokens: number;
  readonly cachedInputTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly averageSeconds: number | null;
}

export interface ProductModelRow {
  readonly provider: string;
  readonly model: string;
  readonly requests: number;
  readonly share: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface ProductNamedCount {
  readonly name: string;
  readonly count: number;
  readonly failures: number;
}

export interface ProductUsageSummary {
  readonly days: number;
  readonly totals: {
    readonly activeInstalls: number;
    readonly averageDailyInstalls: number;
    readonly turns: number;
    readonly requests: number;
    readonly threads: number;
    readonly inputTokens: number;
    readonly cachedInputTokens: number;
    readonly outputTokens: number;
    readonly reasoningTokens: number;
    readonly toolFailures: number;
    readonly delegatedTasks: number;
  };
  readonly daily: readonly { readonly day: string; readonly installs: number; readonly turns: number; readonly requests: number; readonly tokens: number }[];
  readonly providers: readonly ProductProviderRow[];
  readonly models: readonly ProductModelRow[];
  readonly requestKinds: readonly ProductNamedCount[];
  readonly surfaces: readonly ProductNamedCount[];
  readonly workspaces: readonly ProductNamedCount[];
  readonly features: readonly ProductNamedCount[];
  readonly tools: readonly ProductNamedCount[];
  readonly platforms: readonly { readonly name: string; readonly installs: number }[];
  readonly versions: readonly { readonly name: string; readonly installs: number }[];
  /** Ready to paste into a social post; only aggregate numbers. */
  readonly post: string;
}

const percent = (part: number, whole: number) => (whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10);

function named(rows: readonly ProductUsageRow[], pick: (row: ProductUsageRow) => string, limit: number): ProductNamedCount[] {
  const by = new Map<string, { count: number; failures: number }>();
  for (const row of rows) {
    const name = pick(row) || "unknown";
    const entry = by.get(name) ?? { count: 0, failures: 0 };
    entry.count += row.count;
    entry.failures += row.failures;
    by.set(name, entry);
  }
  return [...by].map(([name, value]) => ({ name, ...value })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Human-sized numbers for the post: 1.2K, 3.4M, 5.6B. */
export function compactNumber(value: number): string {
  const units: [number, string][] = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  for (const [size, unit] of units) if (value >= size) return `${(value / size).toFixed(value >= size * 100 ? 0 : 1).replace(/\.0$/, "")}${unit}`;
  return String(Math.round(value));
}

const PROVIDER_NAMES: Record<string, string> = {
  claudeAgent: "Claude", claude: "Claude", codex: "Codex", opencode: "OpenCode", cursor: "Cursor", grok: "Grok",
  antigravity: "Antigravity", kiro: "Kiro", pi: "Pi", gemini: "Gemini", copilot: "Copilot", acp: "ACP agents",
};
export const providerLabel = (provider: string) => PROVIDER_NAMES[provider] ?? provider;

export function productPost(summary: Omit<ProductUsageSummary, "post">): string {
  const { totals, providers, models, days } = summary;
  if (totals.requests === 0 && totals.turns === 0) return "";
  const lines = [`ADCode in the last ${days} days:`];
  lines.push(`• ${compactNumber(totals.activeInstalls)} people ran coding agents in ADCode`);
  lines.push(`• ${compactNumber(totals.requests)} agent requests and ${compactNumber(totals.inputTokens + totals.outputTokens)} tokens`);
  const top = providers.slice(0, 4).map((row) => `${providerLabel(row.provider)} ${row.share}%`);
  if (top.length > 0) lines.push(`• Agents used: ${top.join(", ")}`);
  const model = models[0];
  if (model !== undefined && model.model !== "") lines.push(`• Most used model: ${model.model} (${model.share}% of requests)`);
  if (totals.threads > 0) lines.push(`• ${compactNumber(totals.threads)} new threads started`);
  lines.push("", "Bring your own Claude, Codex or OpenCode: https://adcode.bluethenics.com");
  return lines.join("\n");
}

/** What the admin page shows for a range: totals, providers, models, tools, and a post. */
export function summarizeProductUsage(rows: readonly ProductUsageRow[], installs: ProductInstallStats, startDay: string, endDay: string): ProductUsageSummary {
  const start = Date.parse(`${startDay}T00:00:00Z`), end = Date.parse(`${endDay}T00:00:00Z`);
  const days = Math.max(1, Math.round((end - start) / 86_400_000));
  const inRange = rows.filter((row) => {
    const at = Date.parse(`${row.day}T00:00:00Z`);
    return Number.isFinite(at) && at >= start && at < end;
  });
  const of = (event: ProductEvent) => inRange.filter((row) => row.event === event);
  const requests = of("provider.request.completed");
  const sum = (list: readonly ProductUsageRow[], field: keyof Pick<ProductUsageRow, "count" | "failures" | "inputTokens" | "cachedInputTokens" | "outputTokens" | "reasoningTokens" | "durationMs">) =>
    list.reduce((total, row) => total + row[field], 0);
  const totalRequests = sum(requests, "count");
  const installsByProvider = new Map(installs.byProvider.map((row) => [row.name, row.installs]));

  const providerMap = new Map<string, ProductUsageRow[]>();
  for (const row of requests) providerMap.set(row.provider, [...(providerMap.get(row.provider) ?? []), row]);
  const providers = [...providerMap].map(([provider, list]): ProductProviderRow => {
    const n = sum(list, "count");
    return {
      provider,
      requests: n,
      share: percent(n, totalRequests),
      installs: installsByProvider.get(provider) ?? 0,
      failureRate: percent(sum(list, "failures"), n),
      inputTokens: sum(list, "inputTokens"),
      cachedInputTokens: sum(list, "cachedInputTokens"),
      outputTokens: sum(list, "outputTokens"),
      reasoningTokens: sum(list, "reasoningTokens"),
      averageSeconds: n === 0 ? null : Math.round(sum(list, "durationMs") / n / 100) / 10,
    };
  }).sort((a, b) => b.requests - a.requests);

  const modelMap = new Map<string, ProductUsageRow[]>();
  for (const row of requests) {
    const key = `${row.provider}\u0000${row.model}`;
    modelMap.set(key, [...(modelMap.get(key) ?? []), row]);
  }
  const models = [...modelMap].map(([key, list]): ProductModelRow => {
    const [provider = "", model = ""] = key.split("\u0000");
    const n = sum(list, "count");
    return { provider, model, requests: n, share: percent(n, totalRequests), inputTokens: sum(list, "inputTokens"), outputTokens: sum(list, "outputTokens") };
  }).sort((a, b) => b.requests - a.requests).slice(0, 40);

  const dayMap = new Map<string, { turns: number; requests: number; tokens: number }>();
  for (let at = start; at < end; at += 86_400_000) dayMap.set(new Date(at).toISOString().slice(0, 10), { turns: 0, requests: 0, tokens: 0 });
  for (const row of inRange) {
    const entry = dayMap.get(row.day);
    if (!entry) continue;
    if (row.event === "client.turn.requested") entry.turns += row.count;
    if (row.event === "provider.request.completed") {
      entry.requests += row.count;
      entry.tokens += row.inputTokens + row.outputTokens;
    }
  }
  const installsByDay = new Map(installs.daily.map((row) => [row.day, row.installs]));
  const daily = [...dayMap].map(([day, value]) => ({ day, installs: installsByDay.get(day) ?? 0, ...value }));
  const tools = of("mcp.tool.invoked");

  const summary: Omit<ProductUsageSummary, "post"> = {
    days,
    totals: {
      activeInstalls: installs.unique,
      averageDailyInstalls: daily.length === 0 ? 0 : Math.round(daily.reduce((total, row) => total + row.installs, 0) / daily.length),
      turns: sum(of("client.turn.requested"), "count"),
      requests: totalRequests,
      threads: sum(of("client.thread.started"), "count"),
      inputTokens: sum(requests, "inputTokens"),
      cachedInputTokens: sum(requests, "cachedInputTokens"),
      outputTokens: sum(requests, "outputTokens"),
      reasoningTokens: sum(requests, "reasoningTokens"),
      toolFailures: sum(tools, "failures"),
      delegatedTasks: sum(of("mcp.delegated_task.finished"), "count"),
    },
    daily,
    providers,
    models,
    requestKinds: named(requests, (row) => row.detail, 10),
    surfaces: named(of("client.turn.requested"), (row) => row.surface, 10),
    workspaces: named(of("client.thread.started"), (row) => row.detail, 10),
    features: named(of("feature.used"), (row) => row.detail, 40),
    tools: named(tools, (row) => row.detail, 40),
    platforms: installs.byPlatform.slice(0, 12),
    versions: installs.byVersion.slice(0, 12),
  };
  return { ...summary, post: productPost(summary) };
}
