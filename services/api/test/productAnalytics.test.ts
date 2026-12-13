import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseProductBatch, summarizeProductUsage, PRODUCT_EVENTS_KEY, type ProductAnalyticsStore, type ProductBatch, type ProductInstallStats } from "../src/productAnalytics.ts";
import { createApiServer, type ApiServer } from "../src/server.ts";
import { createMemoryStore } from "../src/memoryStore.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 11, 13, 12);
const INSTALL = "a".repeat(64);
const at = (hoursAgo: number) => new Date(NOW - hoursAgo * 3_600_000).toISOString();
let next = 0;
const uuid = () => `0193b000-0000-7000-8000-${String(next++).padStart(12, "0")}`;
const event = (name: string, properties: Record<string, unknown>, hoursAgo = 1) => ({
  uuid: uuid(), event: name, distinct_id: INSTALL, timestamp: at(hoursAgo),
  properties: { installId: INSTALL, serverOs: "windows", serverAppVersion: "3.1.0", ...properties },
});
const request = (provider: string, model: string, extra: Record<string, unknown> = {}) =>
  event("provider.request.completed", { provider, model, requestKind: "user", terminalStatus: "completed", inputTokens: 1000, outputTokens: 200, durationMs: 4000, ...extra });

describe("product analytics batches", () => {
  it("keeps daily totals per provider and model, and the hashed install as a person", () => {
    const batch = parseProductBatch({ api_key: PRODUCT_EVENTS_KEY, batch: [
      request("claudeAgent", "claude-opus-4-7", { cachedInputTokens: 600, childInputTokens: 50 }),
      request("claudeAgent", "claude-opus-4-7", { terminalStatus: "failed" }),
      request("codex", "gpt-5.5"),
      event("client.turn.requested", { surface: "desktop" }),
    ] }, NOW);
    expect(batch).not.toBeNull();
    const claude = batch!.rows.find((row) => row.provider === "claudeAgent");
    expect(claude).toMatchObject({ event: "provider.request.completed", model: "claude-opus-4-7", detail: "user", count: 2, failures: 1, inputTokens: 2050, cachedInputTokens: 600, outputTokens: 400, durationMs: 8000 });
    expect(batch!.installs).toEqual([{ day: "2026-12-13", installId: INSTALL, platform: "windows", appVersion: "3.1.0" }]);
    expect(batch!.installProviders.map((row) => row.provider).sort()).toEqual(["claudeAgent", "codex"]);
  });

  it("never keeps free text: prompts, paths and odd values drop to empty", () => {
    const batch = parseProductBatch({ api_key: PRODUCT_EVENTS_KEY, batch: [
      request("claudeAgent", "fix the bug in C:\\Users\\me\\secret.ts please", { prompt: "my code", cwd: "/home/me" }),
      request("codex", "please fix my login bug"),
      event("feature.used", { feature: "x".repeat(200) }),
    ] }, NOW);
    expect(batch!.rows.map((row) => [row.provider, row.model])).toEqual([["claudeAgent", ""], ["codex", ""]]);
    expect(JSON.stringify(batch)).not.toMatch(/secret|my code|home|login/);
  });

  it("refuses stray traffic and drops events it does not keep", () => {
    expect(parseProductBatch({ api_key: "phc_other", batch: [request("codex", "gpt-5.5")] }, NOW)).toBeNull();
    expect(parseProductBatch({ api_key: PRODUCT_EVENTS_KEY, batch: [] }, NOW)).toBeNull();
    expect(parseProductBatch({ api_key: PRODUCT_EVENTS_KEY, batch: [{ ...request("codex", "gpt-5.5"), uuid: "nope" }] }, NOW)).toBeNull();
    const kept = parseProductBatch({ api_key: PRODUCT_EVENTS_KEY, batch: [
      event("agent.feedback", { message: "hi" }),
      request("codex", "gpt-5.5", {}),
      { ...request("codex", "gpt-5.5"), timestamp: at(24 * 5) },
    ] }, NOW);
    expect(kept!.rows).toHaveLength(1);
    expect(kept!.rows[0]!.count).toBe(1);
  });

  it("gives a retried batch the same key", () => {
    const body = { api_key: PRODUCT_EVENTS_KEY, batch: [request("codex", "gpt-5.5"), request("codex", "gpt-5.5")] };
    expect(parseProductBatch(body, NOW)!.key).toBe(parseProductBatch(body, NOW + 60_000)!.key);
  });
});

describe("product usage summary", () => {
  it("ranks providers and models, fills every day and writes a post of totals only", () => {
    const batch = parseProductBatch({ api_key: PRODUCT_EVENTS_KEY, batch: [
      request("claudeAgent", "claude-opus-4-7"), request("claudeAgent", "claude-opus-4-7"), request("claudeAgent", "claude-sonnet-4-6"),
      request("codex", "gpt-5.5"),
      event("client.turn.requested", { surface: "mobile" }),
      event("client.thread.started", { workspaceStrategy: "worktree" }),
      event("mcp.tool.invoked", { tool: "delegate_task", outcome: "error" }),
    ] }, NOW)!;
    const installs: ProductInstallStats = {
      unique: 1, daily: [{ day: "2026-12-13", installs: 1 }], byPlatform: [{ name: "windows", installs: 1 }],
      byVersion: [{ name: "3.1.0", installs: 1 }], byProvider: [{ name: "claudeAgent", installs: 1 }, { name: "codex", installs: 1 }],
    };
    const summary = summarizeProductUsage(batch.rows, installs, "2026-12-07", "2026-12-14");
    expect(summary.days).toBe(7);
    expect(summary.daily).toHaveLength(7);
    expect(summary.daily.at(-1)).toEqual({ day: "2026-12-13", installs: 1, turns: 1, requests: 4, tokens: 4800 });
    expect(summary.providers.map((row) => [row.provider, row.requests, row.share, row.installs])).toEqual([["claudeAgent", 3, 75, 1], ["codex", 1, 25, 1]]);
    expect(summary.models[0]).toMatchObject({ model: "claude-opus-4-7", requests: 2, share: 50 });
    expect(summary.tools).toEqual([{ name: "delegate_task", count: 1, failures: 1 }]);
    expect(summary.totals).toMatchObject({ activeInstalls: 1, requests: 4, turns: 1, threads: 1, toolFailures: 1 });
    expect(summary.post).toContain("Claude 75%, Codex 25%");
    expect(summary.post).toContain("Most used model: claude-opus-4-7 (50% of requests)");
  });

  it("writes no post for an empty range", () => {
    const empty: ProductInstallStats = { unique: 0, daily: [], byPlatform: [], byVersion: [], byProvider: [] };
    expect(summarizeProductUsage([], empty, "2026-12-07", "2026-12-14").post).toBe("");
  });
});

describe("product analytics routes", () => {
  const verifier: TokenVerifier = {
    async verify(token) {
      if (token === "good") return { uid: "u-1", claims: {} };
      if (token === "admin") return { uid: "admin-1", claims: { email: "admin@adcode.test", email_verified: true } };
      return null;
    },
  };
  const recorded: ProductBatch[] = [];
  const productAnalytics: ProductAnalyticsStore = {
    async record(batch) {
      if (recorded.some((seen) => seen.key === batch.key)) return false;
      recorded.push(batch);
      return true;
    },
    async readUsage() { return recorded.flatMap((batch) => batch.rows); },
    async readInstalls() { return { unique: 1, daily: [], byPlatform: [], byVersion: [], byProvider: [] }; },
  };
  let server: ApiServer;
  const send = (body: unknown) => fetch(`${server.url}/v1/product/batch/`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  beforeEach(async () => {
    recorded.length = 0;
    const store = createMemoryStore();
    await store.addAdmin({ email: "admin@adcode.test", addedBy: "setup", addedAt: 0 });
    server = await createApiServer({ store, verifier, productAnalytics });
  });
  afterEach(async () => { await server.close(); });

  it("takes the app's batch without an account, once however often it is retried", async () => {
    const body = { api_key: PRODUCT_EVENTS_KEY, batch: [{ ...request("codex", "gpt-5.5"), timestamp: new Date().toISOString() }] };
    expect((await send(body)).status).toBe(200);
    expect((await send(body)).status).toBe(200);
    expect(recorded).toHaveLength(1);
    expect((await send({ api_key: "phc_other", batch: body.batch })).status).toBe(400);
  });

  it("shows the summary to administrators only", async () => {
    const path = `${server.url}/v1/admin/product-usage?days=7`;
    expect((await fetch(path, { headers: { authorization: "Bearer good" } })).status).toBe(403);
    const response = await fetch(path, { headers: { authorization: "Bearer admin" } });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ days: 7, totals: { activeInstalls: 1 } });
  });
});
