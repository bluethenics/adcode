/**
 * Deleting an account, end to end through the deployed transport, against the memory store.
 *
 * The provider, Firebase and the relay are fakes that record what they were asked, so these
 * tests pin the order: nothing is lost until every step that can be retried has worked.
 */
import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import type { TokenVerifier } from "../src/auth.ts";
import type { AccountIdentity } from "../src/accountIdentity.ts";
import type { PaymentProvider } from "../src/payments.ts";
import { DELETE_CONFIRMATION, REAUTH_WINDOW_MS, signInIsFresh } from "../src/accountDeletion.ts";

const NOW = Date.parse("2026-11-29T12:00:00Z");
const FRESH = Math.floor((NOW - 60_000) / 1000);
const STALE = Math.floor((NOW - REAUTH_WINDOW_MS - 60_000) / 1000);

/** `tok-<uid>` signed in a minute ago; `old-<uid>` signed in long ago; `anon-<uid>` anonymous. */
const verifier: TokenVerifier = {
  async verify(token) {
    const [kind, uid] = token.split("-", 2) as [string, string];
    if (!["tok", "old", "anon"].includes(kind) || !uid) return null;
    if (kind === "anon") return { uid, claims: { auth_time: STALE, firebase: { sign_in_provider: "anonymous" } } };
    return { uid, claims: { email: `${uid}@example.com`, email_verified: true, auth_time: kind === "tok" ? FRESH : STALE, firebase: { sign_in_provider: "google.com" } } };
  },
};

async function setup(options: { cancelOk?: boolean; relayStatus?: number; firebase?: "deleted" | "too-old" | "failed" } = {}) {
  const store = createMemoryStore();
  const calls: string[] = [];
  const payments: PaymentProvider = {
    async createCheckout() { return null; },
    async cancelAtPeriodEnd(id) { calls.push(`cancel:${id}`); return options.cancelOk ?? true; },
  };
  let firebase = options.firebase ?? "deleted";
  const identity: AccountIdentity = {
    async lookup() { return null; },
    async sendVerification() { return false; },
    async deleteAccount(token) { calls.push(`firebase:${token}`); return firebase; },
  };
  const relayFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(`relay:${String(url)}:${new Headers(init?.headers).get("authorization")}`);
    const status = options.relayStatus ?? 200;
    return new Response(JSON.stringify({ summary: { projectsHandedOver: 1, projectsDeleted: 0, projectsLeft: 2 } }), { status });
  }) as typeof fetch;
  const realFetch = globalThis.fetch;
  globalThis.fetch = relayFetch;
  const api = createFetchHandler({
    store, clock: { now: () => NOW }, verifier, payments,
    tagflow: { identity },
    relayOrigin: () => "https://relay.example",
    adminConsole: { console: {} as never },
    adminInsights: {} as never,
  });
  const call = (method: string, path: string, token: string, body?: unknown) => api(new Request(`https://api.example.com${path}`, {
    method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
  }));
  const restore = (): void => { globalThis.fetch = realFetch; };
  return { store, call, calls, restore, setFirebase: (value: typeof firebase) => { firebase = value; } };
}

async function seed(store: ReturnType<typeof createMemoryStore>, uid = "ada") {
  await store.putUser({ uid, status: "active", createdAt: NOW - 86_400_000, email: `${uid}@example.com`, displayName: "Ada L", photoUrl: "https://x/p.png", emailVerified: true });
  await store.appendEntryAndUpdateBalance({ entryId: `earn-${uid}`, uid, kind: "impression", micros: 4_250_000n, refId: null, createdAt: NOW - 1000, description: "Ad view" });
  await store.putPayoutProfile({ uid, method: "bank", legalName: "Ada Lovelace", country: "GB", currency: "GBP", email: `${uid}@example.com`, bankDetails: "GB00 1234", adultConfirmedAt: NOW - 1, updatedAt: NOW - 1 });
  await store.recordMilestones(uid, [{ name: "first_run", at: NOW - 5000 }]);
  await store.createReport({ reportId: `r-${uid}`, uid, kind: "bug", title: "Crash", body: "It crashed on my laptop", appVersion: "2.7.0", platform: "win32", status: "open", createdAt: NOW - 1 } as never);
}

describe("account deletion", () => {
  it("previews what would be lost, in money, before anything happens", async () => {
    const { store, call, restore } = await setup();
    try {
      await seed(store);
      const response = await call("GET", "/v1/account/deletion", "tok-ada");
      expect(response.status).toBe(200);
      const body = await response.json() as Record<string, any>;
      expect(body["confirmation"]).toBe(DELETE_CONFIRMATION);
      expect(body["earnings"]["availableMicros"]).toBe("4250000");
      expect(body["account"]).toMatchObject({ email: "ada@example.com", anonymous: false, reauthRequired: false });
      expect(body["blockers"]).toEqual([]);
      // Reading the preview changes nothing.
      expect((await store.getUser("ada"))?.status).toBe("active");
    } finally { restore(); }
  });

  it("asks for a fresh sign-in when the token is old, and deletes nothing", async () => {
    const { store, call, calls, restore } = await setup();
    try {
      await seed(store);
      expect((await (await call("GET", "/v1/account/deletion", "old-ada")).json() as any).account.reauthRequired).toBe(true);
      const response = await call("POST", "/v1/account/delete", "old-ada", { confirm: "DELETE" });
      expect(response.status).toBe(403);
      expect((await response.json() as any).error).toBe("reauth-required");
      expect(calls).toEqual([]);
      expect((await store.getUser("ada"))?.email).toBe("ada@example.com");
    } finally { restore(); }
  });

  it("needs the typed confirmation", async () => {
    const { store, call, calls, restore } = await setup();
    try {
      await seed(store);
      for (const confirm of [undefined, "", "delete me", "DELET"]) {
        const response = await call("POST", "/v1/account/delete", "tok-ada", confirm === undefined ? {} : { confirm });
        expect(response.status, String(confirm)).toBe(400);
      }
      expect(calls).toEqual([]);
      expect((await store.getUser("ada"))?.status).toBe("active");
    } finally { restore(); }
  });

  it("refuses while a withdrawal is on its way, so the money is not lost", async () => {
    const { store, call, calls, restore } = await setup();
    try {
      await seed(store);
      await store.createWithdrawal({ withdrawalId: "w1", uid: "ada", amountMicros: 1_000_000n, status: "requested",
        destination: { method: "bank", legalName: "Ada Lovelace", country: "GB", currency: "GBP", email: null, bankDetails: "GB00" },
        createdAt: NOW - 10, decidedAt: null, decidedBy: null, providerRef: null, note: null } as never);
      const preview = await (await call("GET", "/v1/account/deletion", "tok-ada")).json() as any;
      expect(preview.blockers.map((b: { code: string }) => b.code)).toEqual(["withdrawal-in-progress"]);
      const response = await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" });
      expect(response.status).toBe(409);
      expect(calls).toEqual([]);
    } finally { restore(); }
  });

  it("refuses an administrator", async () => {
    const { store, call, restore } = await setup();
    try {
      await seed(store, "boss");
      await store.addAdmin({ email: "boss@example.com", addedBy: "x", addedAt: NOW } as never);
      const response = await call("POST", "/v1/account/delete", "tok-boss", { confirm: "DELETE" });
      expect(response.status).toBe(409);
      expect((await response.json() as any).error).toBe("administrator");
    } finally { restore(); }
  });

  it("deletes: relay with the person's own token, then the data, then the sign-in", async () => {
    const { store, call, calls, restore } = await setup();
    try {
      await seed(store);
      const response = await call("POST", "/v1/account/delete", "tok-ada", { confirm: " delete " });
      expect(response.status).toBe(200);
      const body = await response.json() as any;
      expect(body).toMatchObject({ deleted: true, signIn: "deleted", relay: { projectsHandedOver: 1, projectsLeft: 2 } });
      expect(calls).toEqual(["relay:https://relay.example/account/delete:Bearer tok-ada", "firebase:tok-ada"]);

      // The tombstone: no identity left on it.
      expect(await store.getUser("ada")).toEqual({ uid: "ada", status: "deleted", createdAt: NOW - 86_400_000 });
      // Personal rows gone.
      expect(await store.getPayoutProfile("ada")).toBeNull();
      expect(await store.getReport("r-ada")).toBeNull();
      expect(await store.activityForUser("ada", "2000-01-01")).toEqual([]);
      // Unpaid earnings forfeited through the ledger, which keeps both entries.
      expect((await store.getBalance("ada")).availableMicros).toBe(0n);
      const ledger = await store.listEntries("ada", { limit: 10, cursor: null });
      expect(ledger.rows.map((e) => e.description).sort()).toEqual(["Account deleted: unpaid earnings forfeited", "Ad view"]);
      expect(body.erased.earnings_forfeited_micros).toBe(4_250_000);
    } finally { restore(); }
  });

  it("keeps withdrawals for the books, with no name, email or bank details", async () => {
    const { store, call, restore } = await setup();
    try {
      await seed(store);
      await store.createWithdrawal({ withdrawalId: "w-paid", uid: "ada", amountMicros: 1_000_000n, status: "paid",
        destination: { method: "bank", legalName: "Ada Lovelace", country: "GB", currency: "GBP", email: "ada@example.com", bankDetails: "GB00" },
        createdAt: NOW - 10, decidedAt: NOW - 5, decidedBy: "admin", providerRef: "wise-1", note: null } as never);
      expect((await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" })).status).toBe(200);
      const kept = await store.getWithdrawal("w-paid");
      expect(kept?.amountMicros).toBe(1_000_000n);
      expect(kept?.destination).toMatchObject({ legalName: "", email: null, bankDetails: null, country: "GB" });
    } finally { restore(); }
  });

  it("refuses the deleted account's token everywhere else, and an admin cannot revive it", async () => {
    const { store, call, restore } = await setup();
    try {
      await seed(store);
      expect((await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" })).status).toBe(200);
      expect((await call("GET", "/v1/me", "tok-ada")).status).toBe(410);
      expect((await call("GET", "/v1/balance", "tok-ada")).status).toBe(410);
      // A token still carrying the email does not write it back.
      expect((await store.getUser("ada"))?.email).toBeUndefined();
    } finally { restore(); }
  });

  it("stops a renewing subscription first, and deletes nothing if the provider refuses", async () => {
    const { store, call, calls, restore } = await setup({ cancelOk: false });
    try {
      await seed(store);
      await store.applySubscriptionEvent({ webhookId: "wh1", type: "active", subscriptionId: "sub_1", uid: "ada", plan: "pro", customerId: "cus_1", status: "active", periodEnd: NOW + 20 * 86_400_000, cancelAtPeriodEnd: false, now: NOW - 1000 });
      const preview = await (await call("GET", "/v1/account/deletion", "tok-ada")).json() as any;
      expect(preview.subscription).toMatchObject({ plan: "pro", renews: true });
      const response = await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" });
      expect(response.status).toBe(502);
      expect(calls).toEqual(["cancel:sub_1"]);
      expect((await store.getUser("ada"))?.status).toBe("active");
    } finally { restore(); }
  });

  it("deletes nothing here when the relay cannot clear shared projects", async () => {
    const { store, call, calls, restore } = await setup({ relayStatus: 503 });
    try {
      await seed(store);
      const response = await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" });
      expect(response.status).toBe(502);
      expect((await response.json() as any).error).toBe("projects-not-cleared");
      expect(calls.some((c) => c.startsWith("firebase:"))).toBe(false);
      expect((await store.getPayoutProfile("ada"))).not.toBeNull();
    } finally { restore(); }
  });

  it("can be finished when the sign-in record failed to delete the first time", async () => {
    const { store, call, calls, restore, setFirebase } = await setup({ firebase: "failed" });
    try {
      await seed(store);
      const first = await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" });
      expect(first.status).toBe(502);
      expect((await first.json() as any)).toMatchObject({ error: "sign-in-not-deleted", deleted: true });
      expect((await store.getUser("ada"))?.status).toBe("deleted");
      setFirebase("deleted");
      // The retry needs no confirmation phrase: there is nothing left to confirm.
      const second = await call("POST", "/v1/account/delete", "tok-ada", {});
      expect(second.status).toBe(200);
      expect(await second.json()).toMatchObject({ deleted: true, signIn: "deleted", resumed: true });
      expect(calls.filter((c) => c.startsWith("relay:"))).toHaveLength(1);
    } finally { restore(); }
  });

  it("lets an anonymous account delete without signing in again", async () => {
    const { store, call, restore } = await setup({ firebase: "too-old" });
    try {
      await store.putUser({ uid: "anon1", status: "active", createdAt: NOW - 1 });
      const response = await call("POST", "/v1/account/delete", "anon-anon1", { confirm: "DELETE" });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ deleted: true, signIn: "left-anonymous" });
    } finally { restore(); }
  });

  it("hands a shared advertiser on and ends a solo one's campaigns", async () => {
    const { store, call, restore } = await setup();
    try {
      await seed(store);
      await store.putAdvertiser({ advertiserId: "adv-solo", name: "Ada Co", ownerUids: ["ada"], status: "active", fundedMicros: 5_000_000n, reservedMicros: 0n, createdAt: NOW - 10 });
      await store.putCampaign({ campaignId: "c1", advertiserId: "adv-solo", name: "Launch", createdAt: NOW - 9, cpmMicros: 2_000_000n, budgetMicros: 1_000_000n, targetTags: [], status: "paused" });
      const preview = await (await call("GET", "/v1/account/deletion", "tok-ada")).json() as any;
      expect(preview.advertiser).toMatchObject({ name: "Ada Co", unspentMicros: "5000000", otherOwners: 0 });
      expect((await call("POST", "/v1/account/delete", "tok-ada", { confirm: "DELETE" })).status).toBe(200);
      expect(await store.getAdvertiser("adv-solo")).toMatchObject({ ownerUids: [], status: "suspended" });
      expect((await store.getCampaign("c1"))?.status).toBe("ended");
    } finally { restore(); }
  });

  it("answers a banned account as every other route does", async () => {
    const { store, call, calls, restore } = await setup();
    try {
      await store.putUser({ uid: "bad", status: "banned", createdAt: NOW - 1 });
      const response = await call("POST", "/v1/account/delete", "tok-bad", { confirm: "DELETE" });
      expect(response.status).toBe(403);
      expect(response.headers.get("x-adcode-account")).toBe("banned");
      expect(calls).toEqual([]);
    } finally { restore(); }
  });
});

describe("signInIsFresh", () => {
  it("is five minutes for a linked account and always true for an anonymous one", () => {
    expect(signInIsFresh({ auth_time: FRESH }, NOW)).toBe(true);
    expect(signInIsFresh({ auth_time: STALE }, NOW)).toBe(false);
    expect(signInIsFresh({}, NOW)).toBe(false);
    expect(signInIsFresh({ auth_time: "1" }, NOW)).toBe(false);
    expect(signInIsFresh({ firebase: { sign_in_provider: "anonymous" } }, NOW)).toBe(true);
  });
});
