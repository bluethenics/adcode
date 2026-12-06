/**
 * The desktop's in-app ad places (adPlaces.ts, 2026-12-06): an administrator turns a place off
 * for everyone, apps read it from a route of its own, and receipts say where a card was shown.
 */
import { describe, expect, it } from "vitest";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { parseReceiptsRequest } from "../src/contract.ts";
import { parseAdSafety } from "../src/adSafety.ts";
import { AD_PLACES, parsePlacesOff, placeViewRows, summarizePlaceViews } from "../src/adPlaces.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 11, 6, 12);
const DAY = 86_400_000;

describe("the place switches", () => {
  it("accepts only the four places, each once, in a fixed order", () => {
    expect(parsePlacesOff(["terminal", "new-chat"])).toEqual(["new-chat", "terminal"]);
    expect(parsePlacesOff([])).toEqual([]);
    expect(parsePlacesOff(["corner"])).toBeNull();
    expect(parsePlacesOff("terminal")).toBeNull();
  });
  it("saves with the other safety switches, and a page from before them keeps what is saved", () => {
    expect(parseAdSafety({ creativeReview: "all", cardsNeedVerifiedEmail: true, placesOff: ["sidebar"] })).toEqual({ creativeReview: "all", cardsNeedVerifiedEmail: true, placesOff: ["sidebar"] });
    expect(parseAdSafety({ creativeReview: "all", cardsNeedVerifiedEmail: true })).toEqual({ creativeReview: "all", cardsNeedVerifiedEmail: true });
    expect(parseAdSafety({ creativeReview: "all", cardsNeedVerifiedEmail: true, placesOff: ["everywhere"] })).toBeNull();
  });
});

describe("a receipt's place", () => {
  const receipt = { receiptId: "r1", creativeId: "cr_1", shownAt: NOW, dwellMs: 5000, themeKind: "dark", outcome: "impression" };
  it("is kept when it is one of the places", () => {
    expect(parseReceiptsRequest({ receipts: [{ ...receipt, placement: "terminal" }] })?.receipts[0]?.placement).toBe("terminal");
  });
  it("is dropped, never refused, when it is not: a newer app's place must not cost a receipt", () => {
    const parsed = parseReceiptsRequest({ receipts: [{ ...receipt, placement: "somewhere-new" }] });
    expect(parsed?.receipts).toHaveLength(1);
    expect(parsed?.receipts[0]).not.toHaveProperty("placement");
  });
  it("counts views and clicks only, and only placed ones", () => {
    const rows = placeViewRows("u1", [
      { receiptId: "a", outcome: "impression", placement: "new-chat" },
      { receiptId: "b", outcome: "dismissed", placement: "new-chat" },
      { receiptId: "c", outcome: "click", placement: "sidebar" },
      { receiptId: "d", outcome: "impression" },
    ], NOW);
    expect(rows.map((row) => row.receiptId)).toEqual(["a", "c"]);
  });
  it("is summed per place over one and seven days", () => {
    const summary = summarizePlaceViews([
      { uid: "u1", receiptId: "a", placement: "new-chat", outcome: "impression", at: NOW - 1000 },
      { uid: "u2", receiptId: "b", placement: "new-chat", outcome: "impression", at: NOW - 3 * DAY },
      { uid: "u2", receiptId: "c", placement: "new-chat", outcome: "click", at: NOW - 3 * DAY },
      { uid: "u3", receiptId: "d", placement: "new-chat", outcome: "impression", at: NOW - 9 * DAY },
    ], NOW);
    expect(summary.places.map((place) => place.placement)).toEqual([...AD_PLACES]);
    expect(summary.places[0]).toEqual({ placement: "new-chat", views1d: 1, views7d: 2, clicks7d: 1, accounts7d: 2 });
    expect(summary.places[1]).toEqual({ placement: "running-now", views1d: 0, views7d: 0, clicks7d: 0, accounts7d: 0 });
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
    return { store, handle: createFetchHandler({ store, clock: { now: () => NOW }, verifier }) };
  }
  const admin = (path: string, init: RequestInit = {}) => new Request(`https://api.example.com/v1/admin/${path}`, { ...init, headers: { authorization: "Bearer boss", "content-type": "application/json" } });
  const places = () => new Request("https://api.example.com/v1/ads/places");

  it("answers every place on until an administrator turns one off, without a sign-in", async () => {
    const { handle } = await api();
    expect(await (await handle(places())).json()).toEqual({ off: [] });
    const saved = await handle(admin("ad-safety", { method: "PUT", body: JSON.stringify({ creativeReview: "new-advertisers", cardsNeedVerifiedEmail: true, placesOff: ["terminal"] }) }));
    expect(saved.status).toBe(200);
    expect(await (await handle(places())).json()).toEqual({ off: ["terminal"] });
    // Saving from a page that does not know the places keeps them.
    await handle(admin("ad-safety", { method: "PUT", body: JSON.stringify({ creativeReview: "all", cardsNeedVerifiedEmail: true }) }));
    expect(await (await handle(places())).json()).toEqual({ off: ["terminal"] });
  });

  it("records where an uploaded card was shown, once per receipt, and shows it to the administrator", async () => {
    const { handle } = await api();
    const upload = () => handle(new Request("https://api.example.com/v1/receipts", {
      method: "POST",
      headers: { authorization: "Bearer viewer", "content-type": "application/json" },
      body: JSON.stringify({ receipts: [
        { receiptId: "r-1", creativeId: "cr_missing", shownAt: NOW - 9000, dwellMs: 8000, themeKind: "dark", outcome: "impression", placement: "new-chat" },
        { receiptId: "r-2", creativeId: "cr_missing", shownAt: NOW - 9000, dwellMs: 8000, themeKind: "dark", outcome: "impression" },
      ] }),
    }));
    expect((await upload()).status).toBe(200);
    expect((await upload()).status).toBe(200);
    const read = await (await handle(admin("ad-safety"))).json() as { places: { places: { placement: string; views7d: number; accounts7d: number }[] } };
    expect(read.places.places.find((place) => place.placement === "new-chat")).toMatchObject({ views7d: 1, accounts7d: 1 });
    expect(read.places.places.find((place) => place.placement === "terminal")).toMatchObject({ views7d: 0 });
  });
});
