/**
 * The first-deposit match (advertiserOffer.ts, 2026-12-02): an advertiser's first deposit of
 * $50 or more gets $50 of ad credit, once per advertiser and per owner, and money going back
 * takes the match with it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { DEFAULT_ADVERTISER_OFFER, bonusOrderId, matchFor, offerLive, parseAdvertiserOffer, publicOffer } from "../src/advertiserOffer.ts";
import type { NormalizedProviderEvent } from "../src/providerEvents.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 11, 2);
const ON = { ...DEFAULT_ADVERTISER_OFFER, enabled: true };

describe("the offer's rules", () => {
  it("is off until an administrator turns it on, and the site then shows nothing", () => {
    expect(DEFAULT_ADVERTISER_OFFER.enabled).toBe(false);
    expect(publicOffer(DEFAULT_ADVERTISER_OFFER, NOW)).toMatchObject({ live: false });
  });

  it("matches a deposit of at least the minimum, once, while it runs", () => {
    expect(matchFor(ON, NOW, 50_000_000n, false)).toBe(50_000_000n);
    expect(matchFor(ON, NOW, 500_000_000n, false)).toBe(50_000_000n);
    expect(matchFor(ON, NOW, 49_990_000n, false)).toBe(0n);
    expect(matchFor(ON, NOW, 50_000_000n, true)).toBe(0n);
    expect(matchFor({ ...ON, endsAt: NOW - 1 }, NOW, 50_000_000n, false)).toBe(0n);
    expect(offerLive({ ...ON, endsAt: NOW + 1 }, NOW)).toBe(true);
  });

  it("accepts whole dollars, a bonus no larger than the minimum, and an end within a year", () => {
    expect(parseAdvertiserOffer({ enabled: true, minimumDollars: 50, bonusDollars: 50 }, NOW)).toEqual({ enabled: true, minimumMicros: 50_000_000n, bonusMicros: 50_000_000n, endsAt: null });
    expect(parseAdvertiserOffer({ enabled: true, minimumDollars: 50, bonusDollars: 60 }, NOW)).toBeNull();
    expect(parseAdvertiserOffer({ enabled: true, minimumDollars: 50.5, bonusDollars: 50 }, NOW)).toBeNull();
    expect(parseAdvertiserOffer({ enabled: "yes", minimumDollars: 50, bonusDollars: 50 }, NOW)).toBeNull();
    expect(parseAdvertiserOffer({ enabled: true, minimumDollars: 50, bonusDollars: 50, endsAt: NOW - 1 }, NOW)).toBeNull();
    expect(parseAdvertiserOffer({ enabled: true, minimumDollars: 50, bonusDollars: 50, endsAt: NOW + 400 * 86_400_000 }, NOW)).toBeNull();
    expect(parseAdvertiserOffer({ enabled: true, minimumDollars: 50, bonusDollars: 25, endsAt: NOW + 86_400_000 }, NOW)?.endsAt).toBe(NOW + 86_400_000);
  });
});

describe("the match in the payment webhook's credit step", () => {
  let store: ReturnType<typeof createMemoryStore>;

  const advertiser = (advertiserId: string, owner: string) => store.putAdvertiser({ advertiserId, name: advertiserId, ownerUids: [owner], status: "active", fundedMicros: 0n, reservedMicros: 0n, createdAt: 1 });
  const order = (orderId: string, advertiserId: string, amountMicros: bigint) => store.createCreditOrder({
    orderId, advertiserId, amountMicros, currency: "USD", billingCountry: "US", customerEmail: "billing@acme.test",
    status: "checkout_created", providerSessionId: `chk_${orderId}`, checkoutUrl: null, providerPaymentId: null, createdAt: 1, updatedAt: 1,
  });
  const pay = (orderId: string, amountMicros: bigint): Extract<NormalizedProviderEvent, { type: "purchase" }> => ({
    type: "purchase", webhookId: `evt_${orderId}`, paymentId: `pay_${orderId}`, sessionId: `chk_${orderId}`, orderId, amountMicros, currency: "USD",
  });
  const funded = async (advertiserId: string) => (await store.getAdvertiser(advertiserId))?.fundedMicros;

  beforeEach(async () => {
    store = createMemoryStore();
    await store.advertiserOffer!.put({ enabled: true, minimumMicros: 50_000_000n, bonusMicros: 50_000_000n, endsAt: null }, "boss", NOW);
    await advertiser("adv-1", "u-1");
  });

  it("adds $50 to a first $50 deposit, as an order of its own, and never again", async () => {
    await order("ord-1", "adv-1", 50_000_000n);
    expect(await store.applyCreditEvent(pay("ord-1", 50_000_000n))).toMatchObject({ applied: true });
    expect(await funded("adv-1")).toBe(100_000_000n);
    expect(await store.getCreditOrder(bonusOrderId("ord-1"))).toMatchObject({ amountMicros: 50_000_000n, status: "paid", providerPaymentId: null });

    await order("ord-2", "adv-1", 200_000_000n);
    await store.applyCreditEvent(pay("ord-2", 200_000_000n));
    expect(await funded("adv-1")).toBe(300_000_000n);
    expect(await store.getCreditOrder(bonusOrderId("ord-2"))).toBeNull();
  });

  it("waits for a deposit that reaches the minimum", async () => {
    await order("ord-small", "adv-1", 25_000_000n);
    await store.applyCreditEvent(pay("ord-small", 25_000_000n));
    expect(await funded("adv-1")).toBe(25_000_000n);
    await order("ord-big", "adv-1", 50_000_000n);
    await store.applyCreditEvent(pay("ord-big", 50_000_000n));
    expect(await funded("adv-1")).toBe(125_000_000n);
  });

  it("gives an owner's second advertiser account nothing", async () => {
    await order("ord-1", "adv-1", 50_000_000n);
    await store.applyCreditEvent(pay("ord-1", 50_000_000n));
    await advertiser("adv-2", "u-1");
    await order("ord-3", "adv-2", 50_000_000n);
    await store.applyCreditEvent(pay("ord-3", 50_000_000n));
    expect(await funded("adv-2")).toBe(50_000_000n);
  });

  it("matches nothing while the offer is off", async () => {
    await store.advertiserOffer!.put({ enabled: false, minimumMicros: 50_000_000n, bonusMicros: 50_000_000n, endsAt: null }, "boss", NOW);
    await order("ord-1", "adv-1", 50_000_000n);
    await store.applyCreditEvent(pay("ord-1", 50_000_000n));
    expect(await funded("adv-1")).toBe(50_000_000n);
  });

  it("takes the match back with a refund of the deposit", async () => {
    await order("ord-1", "adv-1", 50_000_000n);
    await store.applyCreditEvent(pay("ord-1", 50_000_000n));
    await store.applyCreditEvent({ type: "refund", webhookId: "evt_ref", refundId: "ref_1", paymentId: "pay_ord-1", amountMicros: 50_000_000n });
    expect(await funded("adv-1")).toBe(0n);
    expect((await store.getCreditOrder("ord-1"))?.status).toBe("reversed");
    expect((await store.getCreditOrder(bonusOrderId("ord-1")))?.status).toBe("reversed");
  });

  it("takes back only what is left when the match was already spent", async () => {
    await order("ord-1", "adv-1", 50_000_000n);
    await store.applyCreditEvent(pay("ord-1", 50_000_000n));
    const spent = (await store.getAdvertiser("adv-1"))!;
    // Spending is a reservation that became cost; here, $70 of the $100 is gone.
    await store.putAdvertiser({ ...spent, fundedMicros: 30_000_000n });
    await store.applyCreditEvent({ type: "refund", webhookId: "evt_ref", refundId: "ref_1", paymentId: "pay_ord-1", amountMicros: 10_000_000n });
    expect(await funded("adv-1")).toBe(0n);
  });

  it("returns the match when a dispute is won", async () => {
    await order("ord-1", "adv-1", 50_000_000n);
    await store.applyCreditEvent(pay("ord-1", 50_000_000n));
    await store.applyCreditEvent({ type: "dispute-opened", webhookId: "evt_open", disputeId: "dp_1", paymentId: "pay_ord-1", amountMicros: 50_000_000n });
    expect(await funded("adv-1")).toBe(0n);
    await store.applyCreditEvent({ type: "dispute-release", webhookId: "evt_release", disputeId: "dp_1", paymentId: "pay_ord-1", amountMicros: 50_000_000n });
    expect(await funded("adv-1")).toBe(100_000_000n);
    expect((await store.getCreditOrder(bonusOrderId("ord-1")))?.status).toBe("paid");
  });
});

describe("over HTTP", () => {
  const verifier: TokenVerifier = {
    async verify(token) {
      if (token === "boss") return { uid: "boss", claims: { email: "boss@example.com", email_verified: true } };
      return { uid: token, claims: {} };
    },
  };
  async function api() {
    const store = createMemoryStore();
    await store.addAdmin({ email: "boss@example.com", addedBy: "seed", addedAt: NOW });
    const handle = createFetchHandler({ store, clock: { now: () => NOW }, verifier });
    return { store, handle };
  }
  const request = (path: string, token: string | null, init: RequestInit = {}) => new Request(`https://api.example.com/v1/${path}`, {
    ...init,
    headers: { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }) },
  });

  it("tells anybody whether the offer is on, and an administrator turns it on and off", async () => {
    const { handle } = await api();
    expect(await (await handle(request("advertiser-offer", null))).json()).toMatchObject({ live: false });
    const saved = await handle(request("admin/advertiser-offer", "boss", { method: "PUT", body: JSON.stringify({ enabled: true, minimumDollars: 50, bonusDollars: 50 }) }));
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { offer: unknown }).offer).toMatchObject({ enabled: true, live: true, minimumDollars: 50, bonusDollars: 50, updatedBy: "boss" });
    expect(await (await handle(request("advertiser-offer", null))).json()).toEqual({ live: true, minimumMicros: "50000000", bonusMicros: "50000000", endsAt: null });
    expect((await handle(request("admin/advertiser-offer", "boss", { method: "PUT", body: JSON.stringify({ enabled: true, minimumDollars: 10, bonusDollars: 50 }) }))).status).toBe(400);
  });

  it("keeps the switch from anybody but an administrator", async () => {
    const { handle } = await api();
    expect((await handle(request("admin/advertiser-offer", "someone"))).status).toBe(403);
    expect((await handle(request("admin/advertiser-offer", "someone", { method: "PUT", body: JSON.stringify({ enabled: true, minimumDollars: 50, bonusDollars: 50 }) }))).status).toBe(403);
  });

  it("tells an advertiser whether their deposit has been matched", async () => {
    const { store, handle } = await api();
    await store.advertiserOffer!.put({ enabled: true, minimumMicros: 50_000_000n, bonusMicros: 50_000_000n, endsAt: null }, "boss", NOW);
    await store.putAdvertiser({ advertiserId: "adv-1", name: "Acme", ownerUids: ["u-1"], status: "active", fundedMicros: 0n, reservedMicros: 0n, createdAt: 1 });
    expect(await (await handle(request("portal/offer", "u-1"))).json()).toMatchObject({ live: true, matched: false, matchedMicros: "0" });
    await store.createCreditOrder({ orderId: "ord-1", advertiserId: "adv-1", amountMicros: 50_000_000n, currency: "USD", billingCountry: "US", customerEmail: "a@acme.test", status: "checkout_created", providerSessionId: "chk_1", checkoutUrl: null, providerPaymentId: null, createdAt: 1, updatedAt: 1 });
    await store.applyCreditEvent({ type: "purchase", webhookId: "evt_1", paymentId: "pay_1", sessionId: "chk_1", orderId: "ord-1", amountMicros: 50_000_000n, currency: "USD" });
    expect(await (await handle(request("portal/offer", "u-1"))).json()).toMatchObject({ live: true, matched: true, matchedMicros: "50000000" });
  });
});
