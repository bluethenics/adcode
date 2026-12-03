import { describe, expect, it } from "vitest";
import type { Ad } from "@gravity-ai/api";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { GRAVITY_ENABLED, GRAVITY_PLACEMENTS, GRAVITY_PRODUCTION, GRAVITY_REQUESTS_PER_MINUTE, gravityStatus, parseGravityAdInput, requestGravityAds, safeGravityAd, type GravityAdsCall } from "../src/gravityAds.ts";
import type { TokenVerifier } from "../src/auth.ts";

const NOW = Date.UTC(2026, 10, 29, 12);
const verifier: TokenVerifier = { async verify(token) { return { uid: token, claims: {} }; } };
const AD: Ad = { adText: "Ship faster with Acme CI", title: "Acme CI", brandName: "Acme", cta: "Try free", url: "https://acme.example", clickUrl: "https://api.trygravity.ai/track/click?x=1", impUrl: "https://api.trygravity.ai/ack?x=1", placement: "below_response", placement_id: GRAVITY_PLACEMENTS.desktop };
const BODY = { surface: "desktop", sessionId: "conv_0123456789", os: "windows", messages: [{ role: "assistant", content: "Here is the fix." }, { role: "user", content: "How do I set up CI for this repo?" }] };

describe("Gravity ad requests", () => {
  it("is off, would be live when on, and uses only the registered placements", () => {
    expect(GRAVITY_ENABLED).toBe(false);
    expect(GRAVITY_PRODUCTION).toBe(true);
    expect(gravityStatus(true)).toEqual({ on: false, live: true, configured: true });
    expect(Object.values(GRAVITY_PLACEMENTS)).toEqual(["adcode-desktop-chat-below-answer", "adcode-web-chat-below-answer"]);
    for (const id of Object.values(GRAVITY_PLACEMENTS)) expect(["main", "YOUR_PLACEMENT_ID", "chat-main"]).not.toContain(id);
  });

  it("reads the editor's request and refuses anything else", () => {
    expect(parseGravityAdInput(BODY)).toEqual({ surface: "desktop", sessionId: "conv_0123456789", os: "windows", messages: BODY.messages });
    expect(parseGravityAdInput({ ...BODY, surface: "ios" })).toBeNull();
    expect(parseGravityAdInput({ ...BODY, sessionId: "x" })).toBeNull();
    expect(parseGravityAdInput({ ...BODY, messages: [] })).toBeNull();
    expect(parseGravityAdInput({ ...BODY, messages: [{ role: "system", content: "hi" }] })).toBeNull();
    // Nothing a person asked: nothing to match an ad to.
    expect(parseGravityAdInput({ ...BODY, messages: [{ role: "assistant", content: "Done." }] })).toBeNull();
  });

  it("passes on only an ad with https tracking links", () => {
    expect(safeGravityAd(AD)).toEqual(AD);
    expect(safeGravityAd({ ...AD, clickUrl: "javascript:alert(1)" })).toBeNull();
    expect(safeGravityAd({ ...AD, impUrl: "http://plain.example" })).toBeNull();
    expect(safeGravityAd({ ...AD, adText: " " })).toBeNull();
  });

  it("asks Gravity with the key, the surface's placement, the mode asked for and Cloudflare's address", async () => {
    let seen: Parameters<GravityAdsCall> | null = null;
    const getAds: GravityAdsCall = async (...args) => { seen = args; return { ads: [AD], status: 200, elapsed: "12", requestBody: null }; };
    const outcome = await requestGravityAds({ apiKey: () => "gk_test", getAds, hashUid: async () => "hashed-user", production: false }, parseGravityAdInput(BODY)!, { uid: "uid-1", ip: "203.0.113.7", userAgent: "ADCode/2.7.0" });
    expect(outcome).toEqual({ ads: [AD], status: 200 });
    const [req, messages, placements, opts] = seen!;
    expect(placements).toEqual([{ placement: "below_response", placement_id: "adcode-desktop-chat-below-answer" }]);
    expect(opts).toMatchObject({ apiKey: "gk_test", production: false });
    expect(messages).toEqual(BODY.messages);
    expect(req.headers).toEqual({ "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7" });
    expect(req.body?.gravity_context).toMatchObject({ sessionId: "conv_0123456789", user: { id: "hashed-user" }, device: { device_type: "desktop", os: "windows", ua: "ADCode/2.7.0" } });
  });

  it("answers no ad without a key, and never throws on a failed call", async () => {
    let called = false;
    const getAds: GravityAdsCall = async () => { called = true; throw new Error("network down"); };
    expect(await requestGravityAds({ apiKey: () => undefined, getAds, hashUid: async () => "h" }, parseGravityAdInput(BODY)!, { uid: "u", ip: undefined, userAgent: undefined })).toEqual({ ads: [], status: 0 });
    expect(called).toBe(false);
    expect(await requestGravityAds({ apiKey: () => "gk_test", getAds, hashUid: async () => "h" }, parseGravityAdInput(BODY)!, { uid: "u", ip: undefined, userAgent: undefined })).toEqual({ ads: [], status: 0 });
  });

  it("drops an ad meant for another placement", async () => {
    const getAds: GravityAdsCall = async () => ({ ads: [{ ...AD, placement_id: "someone-else" }], status: 200, elapsed: "1", requestBody: null });
    expect((await requestGravityAds({ apiKey: () => "k", getAds, hashUid: async () => "h" }, parseGravityAdInput(BODY)!, { uid: "u", ip: undefined, userAgent: undefined })).ads).toEqual([]);
  });
});

describe("POST /v1/gravity/ads", () => {
  const post = (api: (request: Request) => Promise<Response>, body: unknown, token: string | null = "uid-1") =>
    api(new Request("https://api.example.com/v1/gravity/ads", { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.4", ...(token === null ? {} : { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) }));

  it("needs a signed-in account", async () => {
    const api = createFetchHandler({ store: createMemoryStore(), clock: { now: () => NOW }, verifier, gravity: { apiKey: () => "k" } });
    expect((await post(api, BODY, null)).status).toBe(401);
  });

  it("returns Gravity's ad, and paces each account", async () => {
    let ip: unknown = null;
    const getAds: GravityAdsCall = async (req) => { ip = req.headers?.["x-real-ip"]; return { ads: [AD], status: 200, elapsed: "5", requestBody: null }; };
    const api = createFetchHandler({ store: createMemoryStore(), clock: { now: () => NOW }, verifier, gravity: { apiKey: () => "k", getAds, enabled: true } });
    const first = await post(api, BODY);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ads: [AD] });
    expect(ip).toBe("198.51.100.4");
    expect((await post(api, { ...BODY, surface: "tv" })).status).toBe(400);
    const statuses: number[] = [];
    for (let i = 0; i < GRAVITY_REQUESTS_PER_MINUTE; i++) statuses.push((await post(api, BODY)).status);
    expect(statuses.at(-1)).toBe(429);
  });

  it("answers no ad when the key is not set", async () => {
    const api = createFetchHandler({ store: createMemoryStore(), clock: { now: () => NOW }, verifier });
    expect(await (await post(api, BODY)).json()).toEqual({ ads: [] });
  });

  it("asks for live ads for people and test ads for administrators", async () => {
    const modes: unknown[] = [];
    const getAds: GravityAdsCall = async (_req, _messages, _placements, opts) => { modes.push(opts?.production); return { ads: [AD], status: 200, elapsed: "5", requestBody: null }; };
    const store = createMemoryStore();
    await store.addAdmin({ email: "admin@example.com", addedAt: NOW, addedBy: "setup" });
    const emailVerifier: TokenVerifier = { async verify(token) { return { uid: token, claims: { email: `${token}@example.com`, email_verified: true } }; } };
    const api = createFetchHandler({ store, clock: { now: () => NOW }, verifier: emailVerifier, gravity: { apiKey: () => "k", getAds, enabled: true } });
    expect((await post(api, BODY, "person")).status).toBe(200);
    expect((await post(api, BODY, "admin")).status).toBe(200);
    expect(modes).toEqual([true, false]);
  });

  it("turned off, answers no ad at once and never asks Gravity", async () => {
    let called = false;
    const getAds: GravityAdsCall = async () => { called = true; return { ads: [AD], status: 200, elapsed: "5", requestBody: null }; };
    const api = createFetchHandler({ store: createMemoryStore(), clock: { now: () => NOW }, verifier, gravity: { apiKey: () => "k", getAds } });
    const response = await post(api, BODY);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ads: [] });
    expect(called).toBe(false);
    // Still signed in only.
    expect((await post(api, BODY, null)).status).toBe(401);
  });
});
