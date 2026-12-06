/**
 * Admin > Advertisers > Behaviour (advertiserBehaviour.ts, 2026-12-06): the funnel read from the
 * tables advertisers' actions already write, and the changes only the new events table keeps.
 */
import { describe, expect, it } from "vitest";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { createMemoryStore } from "../src/memoryStore.ts";
import { summarizeAdvertiserBehaviour, type BehaviourRows } from "../src/advertiserBehaviour.ts";
import { parseBehaviourRows } from "../adapters/advertiserBehaviourStore.ts";

const NOW = Date.UTC(2026, 11, 6, 12);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const rows = (): BehaviourRows => ({
  advertisers: [
    { advertiserId: "a1", createdAt: NOW - 10 * DAY, suspended: false },
    { advertiserId: "a2", createdAt: NOW - 5 * DAY, suspended: false },
    { advertiserId: "a3", createdAt: NOW - 2 * DAY, suspended: false },
    { advertiserId: "a4", createdAt: NOW - 1 * DAY, suspended: false },
    { advertiserId: "old", createdAt: NOW - 200 * DAY, suspended: false },
  ],
  campaigns: [
    { advertiserId: "a1", createdAt: NOW - 10 * DAY + 2 * HOUR, status: "active", cpmMicros: 8_000_000n, budgetMicros: 50_000_000n, tags: 3, spentMicros: 4_000_000n },
    { advertiserId: "a2", createdAt: NOW - 5 * DAY + 4 * HOUR, status: "paused", cpmMicros: 12_000_000n, budgetMicros: 100_000_000n, tags: 0, spentMicros: 0n },
    { advertiserId: "a3", createdAt: NOW - 2 * DAY + 6 * HOUR, status: "paused", cpmMicros: 10_000_000n, budgetMicros: 20_000_000n, tags: 1, spentMicros: 0n },
    { advertiserId: "old", createdAt: NOW - 199 * DAY, status: "ended", cpmMicros: 1n, budgetMicros: 1n, tags: 0, spentMicros: 1n },
  ],
  creatives: [{ advertiserId: "a1", status: "approved" }, { advertiserId: "a2", status: "pending" }],
  orders: [
    { advertiserId: "a1", createdAt: NOW - 10 * DAY + 3 * HOUR, status: "paid", amountMicros: 50_000_000n },
    { advertiserId: "a1", createdAt: NOW - 3 * DAY, status: "paid", amountMicros: 25_000_000n },
    { advertiserId: "a2", createdAt: NOW - 5 * DAY + 5 * HOUR, status: "checkout_created", amountMicros: 100_000_000n },
  ],
  events: [
    { advertiserId: "a1", campaignId: "c1", kind: "campaign-paused", reason: "results", amountMicros: null, at: NOW - DAY },
    { advertiserId: "a1", campaignId: "c1", kind: "campaign-resumed", reason: null, amountMicros: null, at: NOW - HOUR },
    { advertiserId: "a2", campaignId: "c2", kind: "campaign-ended", reason: null, amountMicros: null, at: NOW - HOUR },
    { advertiserId: "a1", campaignId: "c1", kind: "campaign-paused", reason: "results", amountMicros: null, at: NOW - 100 * DAY },
  ],
});

describe("the advertiser funnel", () => {
  it("counts each step once per advertiser, only for advertisers who opened in the window", () => {
    const summary = summarizeAdvertiserBehaviour(rows(), NOW, 30);
    expect(Object.fromEntries(summary.funnel.map((step) => [step.step, step.advertisers]))).toEqual({
      opened: 4, campaign: 3, card: 2, checkout: 2, paid: 1, approved: 1, spent: 1, "paid-again": 1,
    });
    // Built a campaign 2, 4 and 6 hours after opening.
    expect(summary.funnel.find((step) => step.step === "campaign")?.medianHours).toBe(4);
    expect(summary.funnel.find((step) => step.step === "card")?.medianHours).toBeNull();
  });

  it("names the step that lost the largest share", () => {
    expect(summarizeAdvertiserBehaviour(rows(), NOW, 30).dropOff).toMatchObject({ step: "paid", lost: 1, share: 0.5 });
  });

  it("adds up checkouts left unpaid apart from those paid", () => {
    expect(summarizeAdvertiserBehaviour(rows(), NOW, 30).checkouts).toEqual({ opened: 3, paid: 2, abandonedMicros: "100000000", paidMicros: "75000000" });
  });

  it("reports the rates, budgets and targets advertisers chose", () => {
    expect(summarizeAdvertiserBehaviour(rows(), NOW, 30).decisions).toEqual({ campaigns: 3, medianCpmMicros: "10000000", medianBudgetMicros: "50000000", medianTags: 1, untargeted: 1 });
  });

  it("counts changes and stop reasons inside the window only", () => {
    const summary = summarizeAdvertiserBehaviour(rows(), NOW, 30);
    expect(summary.changes).toEqual({ "campaign-paused": 1, "campaign-resumed": 1, "campaign-ended": 1, "budget-moved": 0 });
    expect(summary.stopReasons).toEqual([{ reason: "results", label: "Not enough results", count: 1 }]);
    expect(summary.stopsWithoutReason).toBe(1);
  });

  it("reads the database's rows back with exact money and drops what it does not know", () => {
    const parsed = parseBehaviourRows({
      advertisers: [{ advertiserId: "a1", createdAt: "5", suspended: false }],
      campaigns: [{ advertiserId: "a1", createdAt: 6, status: "active", cpmMicros: "9007199254740993", budgetMicros: "1", tags: 2, spentMicros: "0" }],
      creatives: null,
      orders: [{ advertiserId: "a1", createdAt: 7, status: "paid", amountMicros: "5000000" }],
      events: [{ advertiserId: "a1", campaignId: "c1", kind: "campaign-paused", reason: "nonsense", amountMicros: null, at: 8 }, { kind: "deleted-everything" }],
    });
    expect(parsed.campaigns[0]?.cpmMicros).toBe(9007199254740993n);
    expect(parsed.creatives).toEqual([]);
    expect(parsed.events).toEqual([{ advertiserId: "a1", campaignId: "c1", kind: "campaign-paused", reason: null, amountMicros: null, at: 8 }]);
  });
});

describe("the behaviour route", () => {
  it("records why a campaign stopped and shows it to admins only", async () => {
    const store = createMemoryStore();
    await store.addAdmin({ email: "owner@site.test", addedBy: "setup", addedAt: 0 });
    const handler = createFetchHandler({
      store,
      clock: { now: () => NOW },
      verifier: {
        async verify(token) {
          if (token === "owner") return { uid: "owner", claims: { email: "owner@site.test", email_verified: true } };
          return token === "adv" ? { uid: "adv", claims: { email: "adv@site.test", email_verified: true } } : null;
        },
      },
    });
    const call = (token: string, path: string, body?: unknown) => handler(new Request(`https://site.test${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }));
    expect((await call("adv", "/v1/portal/advertiser", { name: "Acme" })).status).toBe(200);
    const campaign = (await (await call("adv", "/v1/portal/campaigns", { name: "Rust", cpmMicros: "8000000", budgetMicros: "50000000", targetTags: ["lang:rust"] })).json()) as { campaignId: string };
    expect((await call("adv", `/v1/portal/campaigns/${campaign.campaignId}/status`, { status: "ended", reason: "testing" })).status).toBe(200);

    expect((await call("adv", "/v1/admin/advertiser-behaviour")).status).toBe(403);
    const response = await call("owner", "/v1/admin/advertiser-behaviour?days=30");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    const body = (await response.json()) as ReturnType<typeof summarizeAdvertiserBehaviour>;
    expect(body.days).toBe(30);
    expect(body.funnel.slice(0, 2).map((step) => step.advertisers)).toEqual([1, 1]);
    expect(body.changes["campaign-ended"]).toBe(1);
    expect(body.stopReasons).toEqual([{ reason: "testing", label: "Was a test", count: 1 }]);
    expect(JSON.stringify(body)).not.toContain("adv@site.test");
  });
});
