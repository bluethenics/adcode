/**
 * Lifecycle email (lifecycleEmails.ts + 20261202150000_lifecycle_emails.sql, 2026-12-02): the
 * catalogue and the SQL agree, account mail never carries an unsubscribe and updates always do,
 * a job that is no longer true is cancelled rather than sent, and the admin and unsubscribe
 * routes do what they say.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  LIFECYCLE_KINDS, LIFECYCLE_KIND_KEYS, lifecycleActionUrl, runLifecycleBatch,
  type LifecycleAdminStore, type LifecycleJob, type LifecycleKind, type LifecycleStore,
} from "../src/lifecycleEmails.ts";
import type { SendResult } from "../src/mailing.ts";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 11, 3, 9);
const SQL = readFileSync(new URL("../../../supabase/migrations/20261202150000_lifecycle_emails.sql", import.meta.url), "utf8");
const TOKEN = "11111111-2222-4333-8444-555555555555";

describe("the catalogue and the migration", () => {
  it("seeds exactly the kinds, categories and defaults the code knows", () => {
    const seed = /insert into public\.lifecycle_email_kinds\(kind, category, enabled\) values([\s\S]*?);/.exec(SQL)?.[1] ?? "";
    const rows = [...seed.matchAll(/\('([a-z0-9-]+)','(account|updates)',(true|false)\)/g)].map((m) => [m[1], m[2], m[3] === "true"]);
    expect(rows).toEqual(LIFECYCLE_KIND_KEYS.map((kind) => [kind, LIFECYCLE_KINDS[kind].category, LIFECYCLE_KINDS[kind].enabledByDefault]));
  });

  it("has a rule for every kind, and never backfills", () => {
    const prepare = SQL.slice(SQL.indexOf("create function public.email_lifecycle_prepare"), SQL.indexOf("create function public.email_lifecycle_still_due"));
    for (const kind of LIFECYCLE_KIND_KEYS) expect(prepare, kind).toContain(`'${kind}'`);
    expect(SQL).toMatch(/select public\.email_lifecycle_prepare\(\(extract\(epoch from now\(\)\) \* 1000\)::bigint, true\);\s*$/);
  });

  it("keeps the account-paused email off: it could tip off abuse", () => {
    expect(LIFECYCLE_KINDS["adv-suspended"].enabledByDefault).toBe(false);
  });
});

describe("where each button goes", () => {
  const origin = new URL("https://adcode.example");
  it("sends advertisers to the portal, plans to their plan, with campaign tags", () => {
    expect(lifecycleActionUrl(origin, "adv-start-1d")).toMatch(/^https:\/\/adcode\.example\/portal\/campaigns\/new\?.*utm_content=adv-start-1d/);
    expect(lifecycleActionUrl(origin, "adv-payment-failed")).toMatch(/\/portal\/billing\?/);
    expect(lifecycleActionUrl(origin, "adv-budget-spent", { campaignId: "cmp 1" })).toMatch(/\/portal\/campaigns\/cmp%201\?/);
    expect(lifecycleActionUrl(origin, "plan-ending")).toMatch(/\/ai-tokens\?/);
  });
});

/** A store over a list of jobs that records what happened to each. */
function fakeStore(jobs: LifecycleJob[], due: (job: LifecycleJob) => boolean = () => true) {
  const finished: { id: string; result: SendResult }[] = [];
  const store: LifecycleStore = {
    async prepare() {},
    async claim() { return jobs; },
    async eligible(id) { return due(jobs.find((job) => job.id === id)!); },
    async finish(id, _lease, result) { finished.push({ id, result }); },
  };
  return { store, finished };
}
const job = (id: string, kind: LifecycleKind, extra: Partial<LifecycleJob> = {}): LifecycleJob => ({
  id, leaseToken: "lease-" + id, kind, email: `${id}@example.com`, name: "Tracewell", data: {},
  unsubscribeToken: LIFECYCLE_KINDS[kind].category === "updates" ? TOKEN : null, offer: null, ...extra,
});
function resend(statuses: number[] = []) {
  const sent: { key: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (_url: string | URL | Request, init?: RequestInit) => {
    const status = statuses.shift() ?? 200;
    sent.push({ key: String((init?.headers as Record<string, string>)["Idempotency-Key"]), body: JSON.parse(String(init?.body)) });
    return status === 200 ? new Response(JSON.stringify({ id: "re_" + sent.length })) : new Response("{}", { status });
  }) as typeof fetch;
  return { fetchImpl, sent };
}
const ready = async () => ({ senderVerified: true, postalAddress: "1 Example Street, Example City" });
const render = async () => ({ subject: "Subject", html: "<p>Hi</p>", text: "Hi" });

describe("the send loop", () => {
  it("waits for a key, a verified sender and a postal address", async () => {
    const { store, finished } = fakeStore([job("a", "adv-payment-failed")]);
    expect((await runLifecycleBatch({ store, settings: ready, siteOrigin: "https://adcode.example", render })).status).toBe("configuration-required");
    expect((await runLifecycleBatch({ store, settings: async () => ({ senderVerified: false, postalAddress: "1 Example Street" }), apiKey: "re_x", webhookSecret: "whsec_x", siteOrigin: "https://adcode.example", render })).status).toBe("configuration-required");
    expect(finished).toEqual([]);
  });

  it("gives updates a one-click unsubscribe and account mail none, each under its own idempotency key", async () => {
    const { store, finished } = fakeStore([job("u", "adv-start-1d"), job("a", "adv-payment-failed")]);
    const { fetchImpl, sent } = resend();
    const result = await runLifecycleBatch({ store, settings: ready, apiKey: "re_x", webhookSecret: "whsec_x", siteOrigin: "https://adcode.example", render, fetchImpl, pauseMs: 0 });
    expect(result).toEqual({ status: "complete", sent: 2, failed: 0 });
    expect(sent.map((s) => s.key)).toEqual(["lifecycle/u", "lifecycle/a"]);
    expect(sent[0]!.body["headers"]).toEqual({ "List-Unsubscribe": `<https://adcode.example/v1/email/unsubscribe?token=${TOKEN}&topic=advertiser>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
    expect(sent[1]!.body["headers"]).toBeUndefined();
    expect(sent[0]!.body["tags"]).toContainEqual({ name: "kind", value: "adv-start-1d" });
    expect(finished.map((f) => f.result)).toEqual([{ providerId: "re_1" }, { providerId: "re_2" }]);
  });

  it("cancels what is no longer true instead of sending it, and never sends an update it can't unsubscribe", async () => {
    const { store, finished } = fakeStore([job("launched", "adv-start-4d"), job("token", "adv-weekly-report", { unsubscribeToken: null })], (j) => j.id !== "launched");
    const { fetchImpl, sent } = resend();
    await runLifecycleBatch({ store, settings: ready, apiKey: "re_x", webhookSecret: "whsec_x", siteOrigin: "https://adcode.example", render, fetchImpl, pauseMs: 0 });
    expect(sent).toEqual([]);
    expect(finished).toEqual([
      { id: "launched", result: { retry: false, code: "no-longer-due" } },
      { id: "token", result: { retry: false, code: "no-unsubscribe-token" } },
    ]);
  });

  it("stops at the first rate limit", async () => {
    const { store } = fakeStore([job("a", "adv-payment-failed"), job("b", "adv-payment-review"), job("c", "plan-ending")]);
    const { fetchImpl, sent } = resend([200, 429]);
    const result = await runLifecycleBatch({ store, settings: ready, apiKey: "re_x", webhookSecret: "whsec_x", siteOrigin: "https://adcode.example", render, fetchImpl, pauseMs: 0 });
    expect(result).toEqual({ status: "complete", sent: 1, failed: 1 });
    expect(sent.length).toBe(2);
  });
});

describe("over HTTP", () => {
  const verifier: TokenVerifier = {
    async verify(token) {
      if (token === "boss") return { uid: "boss", claims: { email: "boss@example.com", email_verified: true } };
      return { uid: token, claims: {} };
    },
  };
  function fakeAdmin() {
    const calls: string[] = [];
    const enabled = new Map<LifecycleKind, boolean>(LIFECYCLE_KIND_KEYS.map((kind) => [kind, LIFECYCLE_KINDS[kind].enabledByDefault]));
    const admin: LifecycleAdminStore = {
      async list() { return LIFECYCLE_KIND_KEYS.map((kind) => ({ kind, enabled: enabled.get(kind)!, pending: 0, sent30d: kind === "adv-start-1d" ? 4 : 0, delivered30d: 0, failed30d: 0, lastSentAt: null })); },
      async setEnabled(kind, on) { enabled.set(kind, on); calls.push(`set:${kind}:${on}`); },
      async unsubscribe(token) { calls.push(`unsubscribe:${token}`); },
      async backfill(_now, send) { calls.push(`backfill:${send}`); return 7; },
    };
    return { admin, calls };
  }
  async function api() {
    const store = createMemoryStore();
    await store.addAdmin({ email: "boss@example.com", addedBy: "seed", addedAt: NOW });
    const { admin, calls } = fakeAdmin();
    const tests: string[] = [];
    const handle = createFetchHandler({
      store, clock: { now: () => NOW }, verifier,
      lifecycleEmails: { admin, sendTest: async (kind, to) => { tests.push(`${kind}->${to}`); return { providerId: "re_test" }; } },
    });
    return { handle, calls, tests };
  }
  const request = (path: string, token: string | null, init: RequestInit = {}) => new Request(`https://api.example.com/v1/${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }) },
  });

  it("lets the email's own link stop call-backs, by page or by one click", async () => {
    const { handle, calls } = await api();
    const page = await handle(request(`email/unsubscribe?token=${TOKEN}&topic=advertiser`, null));
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("Stop advertiser updates?");
    const oneClick = await handle(new Request(`https://api.example.com/v1/email/unsubscribe?token=${TOKEN}&topic=advertiser`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click",
    }));
    expect(oneClick.status).toBe(200);
    expect(await oneClick.text()).toBe("");
    expect(calls).toEqual([`unsubscribe:${TOKEN}`]);
    expect((await handle(request("email/unsubscribe?token=nope&topic=advertiser", null))).status).toBe(400);
  });

  it("shows an administrator every kind, its switch, and the past sign-ups waiting", async () => {
    const { handle, calls, tests } = await api();
    const read = await handle(request("admin/lifecycle-emails", "boss"));
    expect(read.status).toBe(200);
    const body = await read.json() as { kinds: { kind: string; enabled: boolean; sent30d: number; label: string }[]; backfill: number };
    expect(body.kinds.map((k) => k.kind)).toEqual(LIFECYCLE_KIND_KEYS);
    expect(body.kinds[0]).toMatchObject({ kind: "adv-start-1d", sent30d: 4, label: "Day 1 call-back" });
    expect(body.backfill).toBe(7);

    expect((await handle(request("admin/lifecycle-emails", "boss", { method: "POST", body: JSON.stringify({ kind: "adv-suspended", enabled: true }) }))).status).toBe(200);
    expect((await handle(request("admin/lifecycle-emails", "boss", { method: "POST", body: JSON.stringify({ kind: "made-up", enabled: true }) }))).status).toBe(400);
    expect((await handle(request("admin/lifecycle-emails/backfill", "boss", { method: "POST", body: "{}" }))).status).toBe(200);
    expect((await handle(request("admin/lifecycle-emails/test", "boss", { method: "POST", body: JSON.stringify({ kind: "adv-weekly-report" }) }))).status).toBe(200);
    expect(calls).toContain("set:adv-suspended:true");
    expect(calls).toContain("backfill:true");
    expect(tests).toEqual(["adv-weekly-report->boss@example.com"]);
  });

  it("keeps all of it from anybody but an administrator", async () => {
    const { handle, calls } = await api();
    expect((await handle(request("admin/lifecycle-emails", "someone"))).status).toBe(403);
    expect((await handle(request("admin/lifecycle-emails/backfill", "someone", { method: "POST", body: "{}" }))).status).toBe(403);
    expect((await handle(request("admin/lifecycle-emails", null))).status).toBe(401);
    expect(calls.filter((c) => c.startsWith("backfill:true") || c.startsWith("set:"))).toEqual([]);
  });
});
