/**
 * The abuse guard (abuse.ts): detection, bans and their expiry, email-domain blocks, the
 * verification gate, and who may use the admin routes. The SQL is checked against a real
 * Postgres by scripts/check-abuse-sql.mjs; this file checks the service and the in-memory
 * store that mirrors it.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import type { TokenVerifier } from "../src/auth.ts";
import { ACCOUNT_HEADER, BANNED_MESSAGE, bannedBody, suspendedMessage } from "../src/accountBan.ts";
import {
  accountStatusOf, DEFAULT_ABUSE_SETTINGS, normalizeDomain, parseAbuseSettings, parseBanRequest, parseDomainBlock, refusal,
  verificationGate, createConnectionNoter, type AbuseStore,
} from "../src/abuse.ts";
import { overviewFromJson, settingsFromRow, standingFromJson } from "../adapters/abuseStore.ts";
import { isPublicMailbox } from "../src/earningReview.ts";

const NOW = Date.parse("2026-12-07T12:00:00Z");
const HOUR = 3_600_000;
const KEY = "test-connection-key";

/** `tok-<uid>` signs in as `<uid>`, with the address given in EMAILS (or `<uid>@example.com`). */
const EMAILS: Record<string, string> = { boss: "boss@adminco.example" };
const verifier: TokenVerifier = {
  async verify(token) {
    if (!token.startsWith("tok-")) return null;
    const uid = token.slice(4);
    return { uid, claims: { email: EMAILS[uid] ?? `${uid.replace(/@.*/, "")}@${uid.includes("@") ? uid.split("@")[1] : "example.com"}`, email_verified: true } };
  },
};

async function world() {
  const store = createMemoryStore();
  let now = NOW;
  await store.addAdmin({ email: "boss@adminco.example", addedBy: "seed", addedAt: 0 });
  await store.putUser({ uid: "boss", status: "active", createdAt: 0, email: "boss@adminco.example", emailVerified: true });
  await store.putUser({ uid: "fine", status: "active", createdAt: 0, email: "fine@example.com", emailVerified: true });
  const api = createFetchHandler({ store, clock: { now: () => now }, verifier });
  const call = (method: string, path: string, token: string, body?: unknown, headers: Record<string, string> = {}) => api(new Request(`https://api.example.com${path}`, {
    method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...headers },
    ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
  }));
  return { store, abuse: store.abuse as AbuseStore, call, setNow: (at: number) => { now = at; } };
}

describe("admin requests", () => {
  it("parse a ban: one account or several, hours or until lifted, and a reason", () => {
    expect(parseBanRequest({ uid: "a", hours: 24, reason: " Fake  accounts " })).toEqual({ uids: ["a"], hours: 24, reason: "Fake accounts" });
    expect(parseBanRequest({ uids: ["a", "b", "a"], hours: null, reason: "x" })).toEqual({ uids: ["a", "b"], hours: null, reason: "x" });
    expect(parseBanRequest({ uid: "a", hours: 0, reason: "x" })).toBeNull();
    expect(parseBanRequest({ uid: "a", hours: 1.5, reason: "x" })).toBeNull();
    expect(parseBanRequest({ uid: "a", reason: "x" })).toBeNull();
    expect(parseBanRequest({ uid: "a", hours: 1, reason: "" })).toBeNull();
    expect(parseBanRequest({ uid: "a b", hours: 1, reason: "x" })).toBeNull();
    expect(parseBanRequest({ uids: [], hours: 1, reason: "x" })).toBeNull();
  });

  it("parse a domain block, and only a real domain", () => {
    expect(normalizeDomain(" @Farm.Example. ")).toBe("farm.example");
    expect(normalizeDomain("example")).toBeNull();
    expect(normalizeDomain("a..b.com")).toBeNull();
    expect(normalizeDomain("x@y.com")).toBeNull();
    expect(parseDomainBlock({ domain: "farm.example", hours: 168, reason: "Fake accounts" })).toEqual({ domain: "farm.example", hours: 168, reason: "Fake accounts", banAccounts: true });
    expect(parseDomainBlock({ domain: "farm.example", hours: null, reason: "x", banAccounts: false })?.banAccounts).toBe(false);
  });

  it("parse the settings inside the table's bounds", () => {
    const good = { autoBan: true, autoBanHours: 72, domainSignups24h: 5, connectionAccounts24h: 5, fastStartMinutes: 10, verifySendsPerHour: 10, newAccountsPerConnection: 5 };
    expect(parseAbuseSettings(good)).toEqual(good);
    expect(parseAbuseSettings({ ...good, domainSignups24h: 1 })).toBeNull();
    expect(parseAbuseSettings({ ...good, autoBan: "yes" })).toBeNull();
    expect(parseAbuseSettings({ ...good, autoBanHours: undefined })).toBeNull();
  });
});

describe("standing and the refusal", () => {
  it("is refused while a ban or a block is in force; the later end wins and lasting beats both", () => {
    expect(refusal({ ban: null, domain: null })).toBeNull();
    expect(refusal({ ban: { until: 5, reason: "", source: "admin" }, domain: null })).toEqual({ until: 5 });
    expect(refusal({ ban: { until: 5, reason: "", source: "admin" }, domain: { domain: "d.x", until: 9, reason: "" } })).toEqual({ until: 9 });
    expect(refusal({ ban: { until: 5, reason: "", source: "admin" }, domain: { domain: "d.x", until: null, reason: "" } })).toEqual({ until: null });
  });

  it("says when a suspension ends, and keeps the permanent sentence for a ban", () => {
    expect(bannedBody().message).toBe(BANNED_MESSAGE);
    expect(bannedBody()).not.toHaveProperty("until");
    expect(bannedBody(NOW).until).toBe(NOW);
    expect(suspendedMessage(NOW)).toContain("suspended until 2026-12-07 12:00 UTC");
  });

  it("reads the database's answers into the same shapes", () => {
    expect(standingFromJson({ ban: { until: "9", reason: "r", source: "auto" }, domain: null })).toEqual({ ban: { until: 9, reason: "r", source: "auto" }, domain: null });
    expect(standingFromJson(null)).toEqual({ ban: null, domain: null });
    expect(settingsFromRow({ auto_ban: true, auto_ban_hours: 24, domain_signups_24h: 3, connection_accounts_24h: 4, fast_start_minutes: 5, verify_sends_per_hour: 6, new_accounts_per_connection: 7, updated_at: "10", updated_by: "a", last_scan_at: null, last_scan: { expired: 1, domainsExpired: 0, flagged: 2, autoBanned: 0, at: 3 } }))
      .toEqual({ autoBan: true, autoBanHours: 24, domainSignups24h: 3, connectionAccounts24h: 4, fastStartMinutes: 5, verifySendsPerHour: 6, newAccountsPerConnection: 7, updatedAt: 10, updatedBy: "a", lastScanAt: null, lastScan: { expired: 1, domainsExpired: 0, flagged: 2, autoBanned: 0, at: 3 } });
    expect(settingsFromRow(null)).toEqual(DEFAULT_ABUSE_SETTINGS);
    const overview = overviewFromJson({ flags: [{ uid: "u", kind: "domain-burst", reason: "r", evidence: { accounts24h: "7" }, firstAt: 1, lastAt: 2 }, { uid: "v", kind: "not-a-kind" }], actions: [{ id: 1, at: 2, actor: "a", action: "nope" }] }, NOW);
    expect(overview.flags).toHaveLength(1);
    expect(overview.flags[0]!.evidence).toEqual({ accounts24h: 7 });
    expect(overview.actions).toEqual([]);
    expect(overview.countedAt).toBe(NOW);
    // A database from before the totals counts what it listed.
    expect(overview.totals).toEqual({ flaggedAccounts: 1, unsuspended: 1 });
    expect(overviewFromJson({ totals: { flaggedAccounts: 2476, unsuspended: "3" }, flags: [] }, NOW).totals).toEqual({ flaggedAccounts: 2476, unsuspended: 3 });
  });
});

describe("detection", () => {
  it("flags a sign-up burst on one custom domain, never on a public mailbox, and bans only when switched on", async () => {
    const { store, abuse } = await world();
    for (let i = 1; i <= 6; i += 1) await store.putUser({ uid: `farm${i}`, status: "active", createdAt: NOW - i * HOUR, email: `f${i}@farm.example`, emailVerified: true });
    for (let i = 1; i <= 6; i += 1) await store.putUser({ uid: `gm${i}`, status: "active", createdAt: NOW - i * HOUR, email: `g${i}@gmail.com`, emailVerified: true });
    await store.putUser({ uid: "old", status: "active", createdAt: NOW - 30 * 24 * HOUR, email: "o@farm.example" });

    const first = await abuse.scan(NOW);
    expect(first.autoBanned).toBe(0);
    const overview = await abuse.overview(NOW);
    expect(overview.flags.filter((f) => f.kind === "domain-burst").map((f) => f.uid).sort()).toEqual(["farm1", "farm2", "farm3", "farm4", "farm5", "farm6"]);
    expect(overview.flags.find((f) => f.uid === "farm1")?.evidence).toEqual({ accounts24h: 6, accounts7d: 6, verified7d: 6 });
    expect(overview.byDomain).toEqual([expect.objectContaining({ domain: "farm.example", accounts: 6, banned: 0, blocked: false, publicMailbox: false })]);
    expect(overview.totals).toEqual({ flaggedAccounts: 6, unsuspended: 6 });
    expect(overview.bans).toEqual([]);

    await abuse.putSettings({ ...DEFAULT_ABUSE_SETTINGS, autoBan: true, autoBanHours: 24 }, "boss", NOW);
    expect((await abuse.scan(NOW + 60_000)).autoBanned).toBe(6);
    expect(await abuse.standing("farm1", "farm.example", NOW + HOUR)).toMatchObject({ ban: { until: NOW + 60_000 + 24 * HOUR, source: "auto" } });
    expect((await abuse.standing("gm1", "gmail.com", NOW + HOUR)).ban).toBeNull();
    expect((await abuse.standing("old", "farm.example", NOW + HOUR)).ban).toBeNull();
    // Expiry is read-time; the scan only tidies.
    expect((await abuse.standing("farm1", "farm.example", NOW + 60_000 + 24 * HOUR)).ban).toBeNull();
    const later = await abuse.scan(NOW + 25 * HOUR);
    expect(later.expired).toBe(6);
    expect((await abuse.overview(NOW + 25 * HOUR)).actions.filter((a) => a.action === "expire")).toHaveLength(6);
  });

  it("flags many accounts on one connection, never an administrator, and an unban stands", async () => {
    const { store, abuse } = await world();
    for (let i = 1; i <= 5; i += 1) await store.putUser({ uid: `n${i}`, status: "active", createdAt: NOW - HOUR, email: `n${i}@gmail.com`, emailVerified: true });
    const note = createConnectionNoter();
    for (const uid of ["n1", "n2", "n3", "n4", "n5", "boss", "n1"]) await note(abuse, uid, "203.0.113.7", KEY, NOW - HOUR);
    await abuse.putSettings({ ...DEFAULT_ABUSE_SETTINGS, autoBan: true }, "boss", NOW);
    expect((await abuse.scan(NOW)).autoBanned).toBe(5);
    const overview = await abuse.overview(NOW);
    expect(overview.flags.some((f) => f.uid === "boss")).toBe(false);
    expect(overview.byConnection[0]).toMatchObject({ accounts: 5, banned: 5 });
    expect(overview.totals).toEqual({ flaggedAccounts: 5, unsuspended: 0 });
    expect(overview.byConnection[0]!.connection).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(overview)).not.toContain("203.0.113.7");

    expect(await abuse.unban("n2", "boss", NOW + 1)).toBe(true);
    await abuse.scan(NOW + 2);
    expect((await abuse.standing("n2", "gmail.com", NOW + 3)).ban).toBeNull();
  });
});

describe("the overview", () => {
  it("lists accounts still waiting for a decision before suspended ones, and counts all of them", async () => {
    const { store, abuse } = await world();
    for (let i = 1; i <= 6; i += 1) await store.putUser({ uid: `farm${i}`, status: "active", createdAt: NOW - i * HOUR, email: `f${i}@farm.example`, emailVerified: true });
    await abuse.scan(NOW);
    await abuse.ban({ uids: ["farm1", "farm2", "farm3", "farm4"], until: null, reason: "farm", source: "admin", domain: null, actor: "boss", now: NOW });
    const overview = await abuse.overview(NOW);
    expect(overview.flags.slice(0, 2).map((f) => f.banned)).toEqual([false, false]);
    expect(overview.flags.slice(2).every((f) => f.banned)).toBe(true);
    expect(overview.totals).toEqual({ flaggedAccounts: 6, unsuspended: 2 });
  });
});

describe("the verification gate", () => {
  it("refuses a throwaway inbox and flags it", async () => {
    const { store, abuse } = await world();
    await store.putUser({ uid: "temp", status: "active", createdAt: NOW, email: "x@mailinator.com" });
    const refused = await verificationGate({ store, uid: "temp", email: "x@mailinator.com", ip: "198.51.100.1", key: KEY, now: NOW });
    expect(refused).toMatchObject({ status: 403, code: "disposable-email" });
    expect((await abuse.overview(NOW)).flags.map((f) => `${f.uid} ${f.kind}`)).toEqual(["temp disposable-email"]);
  });

  it("lets five new accounts verify from one connection a day, flags and refuses the sixth", async () => {
    const { store, abuse } = await world();
    for (let i = 1; i <= 6; i += 1) await store.putUser({ uid: `v${i}`, status: "active", createdAt: NOW, email: `v${i}@example.org` });
    for (let i = 1; i <= 5; i += 1) expect(await verificationGate({ store, uid: `v${i}`, email: `v${i}@example.org`, ip: "198.51.100.2", key: KEY, now: NOW + i })).toBeNull();
    const sixth = await verificationGate({ store, uid: "v6", email: "v6@example.org", ip: "198.51.100.2", key: KEY, now: NOW + 6 });
    expect(sixth).toMatchObject({ status: 429, code: "too-many-accounts", retryAfter: 86_400 });
    expect((await abuse.overview(NOW + 6)).flags.find((f) => f.uid === "v6")).toMatchObject({ kind: "verify-burst", evidence: { accounts24h: 6 } });
    // Another connection is untouched.
    expect(await verificationGate({ store, uid: "v6", email: "v6@example.org", ip: "198.51.100.3", key: KEY, now: NOW + 7 })).toBeNull();
  });

  it("caps verification links per connection an hour", async () => {
    const { store } = await world();
    for (let i = 1; i <= 10; i += 1) expect(await verificationGate({ store, uid: "fine", email: "fine@example.com", ip: "198.51.100.4", key: KEY, now: NOW + i })).toBeNull();
    expect(await verificationGate({ store, uid: "fine", email: "fine@example.com", ip: "198.51.100.4", key: KEY, now: NOW + 11 })).toMatchObject({ status: 429, code: "verify-rate-limited" });
    expect(await verificationGate({ store, uid: "fine", email: "fine@example.com", ip: "198.51.100.4", key: KEY, now: NOW + HOUR })).toBeNull();
  });

  it("goes ahead when the guard cannot be read: no table must never stop verification", async () => {
    const broken = { bumpRequestCount: async () => { throw new Error("down"); }, abuse: { settings: async () => { throw new Error("down"); } } as unknown as AbuseStore };
    expect(await verificationGate({ store: broken, uid: "u", email: "u@example.org", ip: "198.51.100.5", key: KEY, now: NOW })).toBeNull();
  });

  it("answers the app's verification request with the refusal", async () => {
    const { store, call } = await world();
    await store.putUser({ uid: "temp@mailinator.com", status: "active", createdAt: NOW, email: "temp@mailinator.com" });
    const unverified: TokenVerifier = { async verify() { return { uid: "temp@mailinator.com", claims: { email: "temp@mailinator.com", email_verified: false } }; } };
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier: unverified, tagflow: { identity: { lookup: async () => ({ email: "temp@mailinator.com", emailVerified: false }), sendVerification: async () => true } as never } });
    void call;
    const response = await api(new Request("https://api.example.com/v1/ai/account/verification", { method: "POST", headers: { authorization: "Bearer tok-temp@mailinator.com", "cf-connecting-ip": "198.51.100.6" } }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "disposable-email", sent: false });
  });
});

describe("email-domain blocks", () => {
  it("refuse a new account on the domain or a subdomain on its first request, and ban the ones already there", async () => {
    const { store, abuse, call } = await world();
    await store.putUser({ uid: "on@farm.example", status: "active", createdAt: NOW - HOUR, email: "on@farm.example", emailVerified: true });
    expect((await call("POST", "/v1/admin/abuse/domains", "tok-boss", { domain: "farm.example", hours: 168, reason: "Fake accounts" })).status).toBe(200);
    expect((await abuse.standing("on@farm.example", null, NOW)).ban).toMatchObject({ source: "domain", until: NOW + 168 * HOUR });
    const fresh = await call("GET", "/v1/me", "tok-brandnew@x.farm.example");
    expect(fresh.status).toBe(403);
    expect(fresh.headers.get(ACCOUNT_HEADER)).toBe("banned");
    expect((await call("GET", "/v1/me", "tok-someone@notfarm.example")).status).toBe(200);
  });

  it("refuse public mailbox providers and an administrator's domain", async () => {
    const { call } = await world();
    const gmail = await call("POST", "/v1/admin/abuse/domains", "tok-boss", { domain: "gmail.com", hours: null, reason: "x" });
    expect(gmail.status).toBe(409);
    expect(await gmail.json()).toMatchObject({ error: "public-domain" });
    const own = await call("POST", "/v1/admin/abuse/domains", "tok-boss", { domain: "adminco.example", hours: null, reason: "x" });
    expect(own.status).toBe(409);
    expect(await own.json()).toMatchObject({ error: "admin-domain" });
  });

  it("unblocking lets new accounts in, and lifts the domain's bans when asked", async () => {
    const { store, abuse, call } = await world();
    await store.putUser({ uid: "on@farm.example", status: "active", createdAt: NOW - HOUR, email: "on@farm.example" });
    await call("POST", "/v1/admin/abuse/domains", "tok-boss", { domain: "farm.example", hours: null, reason: "Fake" });
    expect(await (await call("POST", "/v1/admin/abuse/domains/unblock", "tok-boss", { domain: "farm.example", liftBans: true })).json()).toEqual({ domain: "farm.example", lifted: 1 });
    expect((await abuse.standing("on@farm.example", "farm.example", NOW)).ban).toBeNull();
    expect((await call("GET", "/v1/me", "tok-on@farm.example")).status).toBe(200);
  });
});

describe("the admin routes", () => {
  it("answer administrators only", async () => {
    const { call } = await world();
    for (const [method, path] of [["GET", "/v1/admin/abuse"], ["POST", "/v1/admin/abuse/ban"], ["POST", "/v1/admin/abuse/unban"], ["POST", "/v1/admin/abuse/domains"], ["POST", "/v1/admin/abuse/domains/unblock"], ["POST", "/v1/admin/abuse/dismiss"], ["POST", "/v1/admin/abuse/scan"], ["POST", "/v1/admin/abuse/settings"]] as const) {
      expect((await call(method, path, "tok-fine", { uid: "boss", hours: 1, reason: "x", domain: "x.example" })).status, `${method} ${path}`).toBe(403);
    }
    expect((await call("GET", "/v1/admin/abuse", "tok-boss")).status).toBe(200);
  });

  it("ban for a chosen time with a reason, refuse the administrator's own account, and log who did it", async () => {
    const { store, call, setNow } = await world();
    const banned = await call("POST", "/v1/admin/abuse/ban", "tok-boss", { uid: "fine", hours: 24, reason: "Farming" });
    expect(await banned.json()).toEqual({ banned: 1, skipped: 0 });
    const refused = await call("GET", "/v1/me", "tok-fine");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ until: NOW + 24 * HOUR });
    expect((await call("POST", "/v1/admin/abuse/ban", "tok-boss", { uid: "boss", hours: 24, reason: "x" })).status).toBe(409);

    const overview = await (await call("GET", "/v1/admin/abuse", "tok-boss")).json() as { bans: Array<{ uid: string; bannedByEmail: string; reason: string }>; actions: Array<{ action: string; actorEmail: string; subjectUid: string }> };
    expect(overview.bans).toEqual([expect.objectContaining({ uid: "fine", reason: "Farming", bannedByEmail: "boss@adminco.example" })]);
    expect(overview.actions[0]).toMatchObject({ action: "ban", actorEmail: "boss@adminco.example", subjectUid: "fine" });
    expect((await store.listAudit()).some((row) => row.action === "abuse-ban:24h" && row.subjectUid === "fine" && row.adminUid === "boss")).toBe(true);

    expect(await (await call("POST", "/v1/admin/abuse/unban", "tok-boss", { uid: "fine" })).json()).toEqual({ lifted: true });
    expect((await call("GET", "/v1/me", "tok-fine")).status).toBe(200);

    // A lasting ban stays past any date.
    await call("POST", "/v1/admin/abuse/ban", "tok-boss", { uid: "fine", hours: null, reason: "Again" });
    setNow(NOW + 400 * 24 * HOUR);
    expect((await call("GET", "/v1/me", "tok-fine")).status).toBe(403);
  });

  it("the Users page's Active switch also lifts a suspension", async () => {
    const { abuse, call } = await world();
    await abuse.ban({ uids: ["fine"], until: NOW + HOUR, reason: "x", source: "admin", domain: null, actor: "boss", now: NOW - 1 });
    expect((await call("POST", "/v1/admin/users/fine/status", "tok-boss", { status: "active" })).status).toBe(200);
    expect((await call("GET", "/v1/me", "tok-fine")).status).toBe(200);
  });

  it("save settings and run a scan on request", async () => {
    const { call } = await world();
    const settings = { autoBan: true, autoBanHours: 48, domainSignups24h: 4, connectionAccounts24h: 6, fastStartMinutes: 15, verifySendsPerHour: 8, newAccountsPerConnection: 3 };
    expect(await (await call("POST", "/v1/admin/abuse/settings", "tok-boss", settings)).json()).toMatchObject({ settings: { ...settings, updatedBy: "boss" } });
    expect((await call("POST", "/v1/admin/abuse/settings", "tok-boss", { ...settings, autoBanHours: 0 })).status).toBe(400);
    expect(await (await call("POST", "/v1/admin/abuse/scan", "tok-boss")).json()).toMatchObject({ scan: { at: NOW } });
  });

  it("say which migration to run when the guard is not there", async () => {
    const store = createMemoryStore();
    await store.addAdmin({ email: "boss@adminco.example", addedBy: "seed", addedAt: 0 });
    const without = Object.assign(Object.create(Object.getPrototypeOf(store)), store, { abuse: undefined });
    const api = createFetchHandler({ store: without, clock: { now: () => NOW }, verifier });
    const response = await api(new Request("https://api.example.com/v1/admin/abuse", { headers: { authorization: "Bearer tok-boss" } }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ message: expect.stringContaining("20261207120000") });
  });
});

describe("the relays' account status (apps/web/worker.ts)", () => {
  it("is banned while a suspension or a domain block is in force, never for an administrator", async () => {
    const { store, abuse } = await world();
    await store.putUser({ uid: "farmer", status: "active", createdAt: NOW, email: "a@farm.example" });
    expect(await accountStatusOf(store, "fine", NOW)).toBe("active");
    await abuse.ban({ uids: ["fine"], until: NOW + HOUR, reason: "x", source: "admin", domain: null, actor: "boss", now: NOW - 1 });
    expect(await accountStatusOf(store, "fine", NOW)).toBe("banned");
    expect(await accountStatusOf(store, "fine", NOW + HOUR)).toBe("active");
    await abuse.blockDomain({ domain: "farm.example", until: null, reason: "x", actor: "boss", now: NOW, banAccounts: false });
    expect(await accountStatusOf(store, "farmer", NOW)).toBe("banned");
    expect(await accountStatusOf(store, "boss", NOW)).toBe("active");
    expect(await accountStatusOf(store, "nobody", NOW)).toBe("active");
  });

  it("asks the guard, not the user row, so the worker reads the same rule", () => {
    const worker = readFileSync(new URL("../../../apps/web/worker.ts", import.meta.url), "utf8");
    expect(worker).toMatch(/accountStatusOf\(/);
  });
});

describe("the migration's public mailbox list", () => {
  it("is earningReview.ts's list, so the scan and the block refuse exactly the same providers", () => {
    const sql = readFileSync(new URL("../../../supabase/migrations/20261207120000_account_abuse.sql", import.meta.url), "utf8");
    const body = /function public\.abuse_public_domain[\s\S]*?array\[([\s\S]*?)\]\)/.exec(sql)?.[1] ?? "";
    const listed = [...body.matchAll(/'([^']+)'/g)].map((match) => match[1]!);
    const ts = readFileSync(new URL("../src/earningReview.ts", import.meta.url), "utf8");
    const set = /const PUBLIC_MAILBOX = new Set\(\[([\s\S]*?)\]\);/.exec(ts)?.[1] ?? "";
    expect(listed.length).toBeGreaterThan(100);
    expect([...listed].sort()).toEqual([...set.matchAll(/"([^"]+)"/g)].map((match) => match[1]!).sort());
    for (const domain of listed) expect(isPublicMailbox(domain), domain).toBe(true);
    const regional = /const PUBLIC_REGIONAL = \/(.+)\/;/.exec(ts)?.[1];
    expect(sql).toContain(`~ '${regional}'`);
  });
});
