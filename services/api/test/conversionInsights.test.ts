/**
 * Conversion insights: activation events on the milestone flush, the website conversion
 * funnel (spec and report), the admin routes that read both, the home page's lead button, and
 * the country the API stamps on website events.
 */
import { describe, expect, it, vi } from "vitest";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { createMemoryStore } from "../src/memoryStore.ts";
import { parseActivationEvents, type ActivationSummary } from "../src/activation.ts";
import type { AdminInsightsStore } from "../src/adminInsights.ts";
import type { RetentionStore, StoredEvent } from "../src/retention.ts";
import { conversionFromEvents, conversionFunnel, conversionReport, type RawConversion } from "../src/websiteConversion.ts";
import type { WebsiteEvent } from "../src/websiteAnalytics.ts";
import { parseSiteHome, readSiteHome, type SiteHome, type SiteHomeStore } from "../src/siteHome.ts";

const NOW = Date.parse("2026-12-06T15:00:00Z");
const DAY = 86_400_000;

describe("activation events", () => {
  it("accept only fixed names with codes from their lists", () => {
    expect(parseActivationEvents([
      { name: "platform", at: NOW, code: "desktop" },
      { name: "model_connected", at: NOW, code: "key" },
      { name: "agent_run", at: NOW, code: "cli.claude" },
      { name: "feature_used", at: NOW, code: "community.plugins" },
    ])).toHaveLength(4);
    // Nothing a person typed fits: no paths, no spaces, no upper case, no unknown keys.
    for (const bad of [
      { name: "feature_used", at: NOW, code: "C:/Users/ana/secret" },
      { name: "feature_used", at: NOW, code: "fix the login bug" },
      { name: "feature_used", at: NOW, code: "Community.Plugins" },
      { name: "feature_used", at: NOW, code: "a".repeat(41) },
      { name: "model_connected", at: NOW },
      { name: "agent_run", at: NOW, code: "parallel", prompt: "hi" },
      { name: "Keystroke", at: NOW, code: "key" },
      { name: "platform", at: -1, code: "web" },
    ]) expect(parseActivationEvents([bad]), JSON.stringify(bad)).toBeNull();
    // A well-formed name or code from a newer editor is skipped, not stored, and costs the rest nothing.
    expect(parseActivationEvents([
      { name: "agent_run", at: NOW, code: "cli.newagent" },
      { name: "model_connected", at: NOW, code: "sk-live-123" },
      { name: "keystroke", at: NOW, code: "key" },
      { name: "platform", at: NOW, code: "web" },
    ])).toEqual([{ name: "platform", at: NOW, code: "web" }]);
    expect(parseActivationEvents([])).toBeNull();
    expect(parseActivationEvents(Array.from({ length: 101 }, () => ({ name: "platform", at: NOW, code: "web" })))).toBeNull();
  });

  function setup() {
    const recorded: { uid: string; events: readonly StoredEvent[] }[] = [];
    const retention: RetentionStore = {
      async record(uid, _now, events) { recorded.push({ uid, events }); },
      async summary() { return null; }, async refresh() {}, async churned() { return { total: 0, users: [] }; },
      async timeline() { return { user: null, daily: [], events: [] }; },
    };
    const handler = createFetchHandler({
      store: createMemoryStore(), clock: { now: () => NOW }, retention,
      verifier: { async verify(token) { return token === "user" ? { uid: "user", claims: {} } : null; } },
    });
    const post = (body: unknown) => handler(new Request("https://site.test/v1/milestones", {
      method: "POST", headers: { authorization: "Bearer user", "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    return { post, recorded };
  }

  it("ride the milestone flush under their own key, stored beside retention events", async () => {
    const { post, recorded } = setup();
    const response = await post({ events: [{ name: "ai_message", at: NOW }], activation: [{ name: "agent_run", at: NOW, code: "parallel" }, { name: "platform", at: 5, code: "web" }] });
    expect(response.status).toBe(200);
    expect(recorded).toEqual([{ uid: "user", events: [{ name: "ai_message", at: NOW }, { name: "agent_run", at: NOW, code: "parallel" }, { name: "platform", at: NOW - 7 * DAY, code: "web" }] }]);
  });

  it("may travel alone, and a bad one refuses the batch", async () => {
    const { post, recorded } = setup();
    expect((await post({ activation: [{ name: "feature_used", at: NOW, code: "ai.exportchat" }] })).status).toBe(200);
    expect((await post({ events: [{ name: "ai_message", at: NOW }], activation: [{ name: "feature_used", at: NOW, code: "/home/ana" }] })).status).toBe(400);
    expect(recorded).toHaveLength(1);
  });
});

const BASE: Omit<WebsiteEvent, "id" | "session" | "name" | "occurredAt" | "receivedAt"> = { path: "/", source: "direct", campaign: "", device: "desktop", value: 0, placement: "", country: "" };
let next = 0;
const ev = (session: string, name: string, at: number, extra: Partial<WebsiteEvent> = {}): WebsiteEvent =>
  ({ ...BASE, id: `e${(next += 1)}`, session, name, occurredAt: at, receivedAt: at, ...extra });

describe("the website conversion funnel", () => {
  const start = NOW - 3 * DAY;
  const events: WebsiteEvent[] = [
    // a: lands from x.com in Germany, opens the browser editor from the hero.
    ev("a", "page_view", NOW - 2 * DAY, { source: "t.co", country: "DE" }),
    ev("a", "web_app_open", NOW - 2 * DAY + 5_000, { placement: "hero", source: "t.co", country: "DE" }),
    // b: lands on /advertisers, presses advertise, makes an account and a campaign.
    ev("b", "page_view", NOW - 2 * DAY, { path: "/advertisers", source: "google", country: "US" }),
    ev("b", "advertise_click", NOW - 2 * DAY + 1_000, { path: "/advertisers", placement: "hero" }),
    ev("b", "advertiser_created", NOW - 2 * DAY + 2_000, { path: "/portal/campaigns/new" }),
    ev("b", "campaign_created", NOW - 2 * DAY + 3_000, { path: "/portal/campaigns/new" }),
    // c: lands, presses nothing, signs in without a button first (not counted as converted).
    ev("c", "page_view", NOW - DAY, { source: "twitter", country: "DE" }),
    ev("c", "sign_up", NOW - DAY + 1_000),
    // d: a download before the page view it belongs to is not "after landing".
    ev("d", "download_click", NOW - DAY - 1_000, { placement: "sticky" }),
    ev("d", "page_view", NOW - DAY, { path: "/versions" }),
    // e: outside the window.
    ev("e", "page_view", start - 1),
  ];

  it("counts each visit once per step, after its landing page", () => {
    const raw = conversionFromEvents(events, start, NOW + 1);
    expect(raw.totals).toEqual({ landed: 4, cta: 2, browser: 1, desktop: 0, advertise: 1, account: 1, campaign: 1 });
    const landing = Object.fromEntries((raw.breakdowns.landing ?? []).map((row) => [row.label, row.landed]));
    expect(landing).toEqual({ "/": 2, "/advertisers": 1, "/versions": 1 });
    expect(raw.buttons).toContainEqual({ label: "web_app_open:hero", sessions: 1 });
  });

  it("reports drop-off, folded channels, every day of the window and yesterday against the day before", () => {
    const report = conversionReport(conversionFromEvents(events, start, NOW + 1), start, start + 4 * DAY, NOW);
    expect(report.funnel.map((step) => [step.key, step.visits, step.lost])).toEqual([["landed", 4, 0], ["cta", 2, 2], ["account", 1, 1], ["campaign", 1, 0]]);
    expect(report.funnel[1]!.rate).toBe(0.5);
    // t.co and twitter are one channel.
    expect(report.channel.find((row) => row.label === "x")).toMatchObject({ landed: 2, cta: 1 });
    expect(report.country.find((row) => row.label === "(unknown)")).toMatchObject({ landed: 1 });
    expect(report.daily.map((row) => row.label)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(report.dayChange).toMatchObject({ day: "2026-12-05", previousDay: "2026-12-04", current: { landed: 2, cta: 0 }, previous: { landed: 2, cta: 2 } });
    expect(report.today).toMatchObject({ landed: 0 });
  });

  it("has no rate after an empty step", () => {
    expect(conversionFunnel({ landed: 0, cta: 0, browser: 0, desktop: 0, advertise: 0, account: 0, campaign: 0 })[1]!.rate).toBeNull();
  });
});

describe("admin conversion and activation routes", () => {
  const raw: RawConversion = { totals: { landed: 3, cta: 1, browser: 1, desktop: 0, advertise: 0, account: 0, campaign: 0 }, breakdowns: { channel: [{ label: "x.com", landed: 3, cta: 1, browser: 1, desktop: 0, advertise: 0, account: 0, campaign: 0 }] }, buttons: [] };
  const activation: ActivationSummary = {
    builtAt: NOW, days: 30, installs: 2, activeUsers: 5, platforms: [{ code: "desktop", users: 2 }], funnel: [{ step: "first_launch", users: 2 }],
    timeTo: [], connected: { users: 1, byCode: [{ code: "key", users: 1 }], failed: [] }, agents: [], features: [], stuck: [],
  };
  function setup(insights: Partial<AdminInsightsStore>, admin = true) {
    const store = createMemoryStore();
    const fake: AdminInsightsStore = { models: async () => null, model: async () => null, website: async () => null, rebuild: async () => true, ...insights };
    const handle = createFetchHandler({
      store, clock: { now: () => NOW }, adminInsights: fake,
      verifier: { verify: async () => ({ uid: "admin-uid", claims: { email: admin ? "boss@example.test" : "x@example.test", email_verified: true } }) },
    });
    const get = async (path: string) => {
      await store.addAdmin({ email: "boss@example.test", addedBy: "seed", addedAt: NOW });
      return handle(new Request(`https://adcode.test/v1${path}`, { headers: { authorization: "Bearer t" } }));
    };
    return { get };
  }

  it("reads the conversion funnel for whole UTC days up to now", async () => {
    const conversion = vi.fn(async () => raw);
    const { get } = setup({ conversion });
    const response = await get("/admin/insights/conversion?days=7");
    expect(response.status).toBe(200);
    const body = await response.json() as { days: number; channel: { label: string }[]; daily: unknown[] };
    expect(body.days).toBe(7);
    expect(body.channel[0]!.label).toBe("x");
    expect(body.daily).toHaveLength(7);
    expect(conversion).toHaveBeenCalledWith(Date.parse("2026-11-30T00:00:00Z"), NOW + 1);
  });

  it("reads activation for one of the offered windows", async () => {
    const read = vi.fn(async () => activation);
    const { get } = setup({ activation: read });
    expect((await get("/admin/insights/activation?days=14")).status).toBe(200);
    expect(read).toHaveBeenCalledWith(NOW, 14);
    await get("/admin/insights/activation?days=13");
    expect(read).toHaveBeenLastCalledWith(NOW, 30);
  });

  it("says which migration is missing, and refuses non-administrators", async () => {
    const { get } = setup({ conversion: async () => null });
    const missing = await get("/admin/insights/conversion");
    expect(missing.status).toBe(503);
    expect(((await missing.json()) as { message: string }).message).toContain("20261206170000");
    expect((await get("/admin/insights/activation")).status).toBe(503);
    expect((await setup({ conversion: async () => raw }, false).get("/admin/insights/conversion")).status).toBe(403);
  });
});

describe("the home page's lead button", () => {
  function memoryHome(): SiteHomeStore & { saved: SiteHome } {
    const box = { saved: { heroLead: "browser", updatedAt: null, updatedBy: null } as SiteHome };
    return Object.assign(box, {
      async get() { return box.saved; },
      async put(next: { heroLead: "browser" | "desktop" }, uid: string, now: number) { box.saved = { heroLead: next.heroLead, updatedAt: now, updatedBy: uid }; },
    });
  }

  it("accepts only the two leads", () => {
    expect(parseSiteHome({ heroLead: "desktop" })).toEqual({ heroLead: "desktop" });
    for (const bad of [{ heroLead: "advertise" }, { heroLead: "desktop", extra: 1 }, null, []]) expect(parseSiteHome(bad)).toBeNull();
  });

  it("reads as the live page when it cannot be read", async () => {
    expect((await readSiteHome(undefined)).heroLead).toBe("browser");
    expect((await readSiteHome({ get: async () => { throw new Error("down"); }, put: async () => {} })).heroLead).toBe("browser");
  });

  it("is public to read and saved only by an administrator", async () => {
    const store = createMemoryStore();
    const home = memoryHome();
    Object.assign(store, { siteHome: home });
    await store.addAdmin({ email: "boss@example.test", addedBy: "seed", addedAt: NOW });
    const handle = createFetchHandler({
      store, clock: { now: () => NOW },
      verifier: { verify: async (token) => token === "admin" ? { uid: "admin-uid", claims: { email: "boss@example.test", email_verified: true } } : { uid: "u", claims: {} } },
    });
    const call = (path: string, init: RequestInit = {}) => handle(new Request(`https://adcode.test/v1${path}`, init));
    const pub = await call("/site-home");
    expect(pub.status).toBe(200);
    expect(await pub.json()).toEqual({ heroLead: "browser" });
    const put = (token: string, body: unknown) => call("/admin/site-home", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await put("someone", { heroLead: "desktop" })).status).toBe(403);
    expect((await put("admin", { heroLead: "sideways" })).status).toBe(400);
    const saved = await put("admin", { heroLead: "desktop" });
    expect(saved.status).toBe(200);
    expect(await saved.json()).toEqual({ home: { heroLead: "desktop", updatedAt: NOW, updatedBy: "admin-uid" } });
    expect(await (await call("/site-home")).json()).toEqual({ heroLead: "desktop" });
  });
});

describe("website events", () => {
  it("carry the country the edge saw, never one the browser sent", async () => {
    const records: WebsiteEvent[] = [];
    const handler = createFetchHandler({
      store: createMemoryStore(), siteOrigin: "https://site.test", clock: { now: () => NOW },
      verifier: { async verify() { return null; } },
      websiteAnalytics: { async append(events) { records.push(...events); }, async read() { return { events: [], truncated: false }; } },
    });
    const body = [{ id: "11111111-1111-4111-8111-111111111111", session: "22222222-2222-4222-8222-222222222222", name: "web_app_open", path: "/", device: "desktop", source: "direct", campaign: "", value: 0, placement: "hero" }];
    const post = (payload: unknown, country?: string) => handler(new Request("https://site.test/v1/website-events", {
      method: "POST", body: JSON.stringify(payload),
      headers: { origin: "https://site.test", "content-type": "application/json", "user-agent": "Mozilla/5.0 Chrome/126.0", ...(country === undefined ? {} : { "cf-ipcountry": country }) },
    }));
    expect((await post(body, "de")).status).toBe(200);
    expect(records[0]).toMatchObject({ name: "web_app_open", placement: "hero", country: "DE" });
    expect((await post([{ ...body[0], id: "33333333-3333-4333-8333-333333333333", country: "FR" }])).status).toBe(400);
  });
});
