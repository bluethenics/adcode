import { describe, expect, it } from "vitest";
import { parseCampaign, parseServeRequest } from "../src/contract.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { createMemoryStore } from "../src/memoryStore.ts";
import { MAX_REGIONS, campaignMatches, regionsOf, requestRegionTag } from "../src/regions.ts";
import { handleServe } from "../src/serve.ts";

const body = (targetTags: unknown) => ({ name: "Geo test", cpmMicros: "2000000", budgetMicros: "10000000", targetTags });

describe("region targeting", () => {
  it("requires a region match on top of any context match", () => {
    const rustInGermany = ["lang:rust", "geo:DE"];
    expect(campaignMatches(rustInGermany, ["lang:rust", "geo:DE"])).toBe(true);
    expect(campaignMatches(rustInGermany, ["lang:rust", "geo:US"])).toBe(false);
    expect(campaignMatches(rustInGermany, ["lang:python", "geo:DE"])).toBe(false);
    expect(campaignMatches(rustInGermany, ["lang:rust"])).toBe(false);
    // Regions alone, contexts alone, and neither.
    expect(campaignMatches(["geo:US", "geo:CA"], ["lang:go", "geo:CA"])).toBe(true);
    expect(campaignMatches(["lang:go"], ["lang:go", "geo:IN"])).toBe(true);
    expect(campaignMatches([], ["geo:IN"])).toBe(true);
    expect(campaignMatches(["platform:web"], [])).toBe(false);
    expect(campaignMatches(["platform:mobile", "platform:desktop"], ["platform:web"])).toBe(false);
    expect(campaignMatches(["platform:mobile", "platform:desktop"], ["platform:mobile"])).toBe(true);
    expect(campaignMatches(["geo:US"], ["geo:US"])).toBe(true);
    expect(campaignMatches([], [])).toBe(true);
    expect(campaignMatches(["lang:javascript", "lang:typescript", "geo:US"], ["geo:US"])).toBe(false);
    expect(campaignMatches(["lang:javascript", "lang:typescript", "geo:US"], ["geo:DE"])).toBe(false);
    expect(campaignMatches(["lang:javascript", "lang:typescript", "geo:US"], ["lang:python", "geo:US"])).toBe(false);
  });

  it("reads the country from the edge header only, ignoring unknown ones", () => {
    expect(requestRegionTag("de")).toBe("geo:DE");
    expect(requestRegionTag("XX")).toBeNull();
    expect(requestRegionTag("T1")).toBeNull();
    expect(requestRegionTag(undefined)).toBeNull();
  });

  it("keeps campaign countries, drops made-up ones, and refuses too many", () => {
    expect(parseCampaign(body(["lang:rust", "geo:DE", "geo:ZZ", "geo:de"]))?.targetTags).toEqual(["lang:rust", "geo:DE"]);
    expect(regionsOf(["lang:rust", "geo:DE", "geo:FR"])).toEqual(["DE", "FR"]);
    const many = ["US", "CA", "GB", "IE", "DE", "AT", "CH", "FR", "ES", "PT", "IT", "NL", "BE", "LU", "DK", "SE", "NO", "FI", "IS", "PL", "CZ", "SK", "HU", "RO", "BG", "GR", "HR", "SI", "EE", "LV", "LT", "CY", "MT", "TR", "IL", "AE", "SA", "QA", "IN", "PK", "BD", "LK", "NP", "SG", "MY", "TH", "VN", "PH", "ID", "JP", "KR", "TW", "HK", "AU", "NZ", "BR", "AR", "MX", "CL", "CO", "PE"];
    expect(many.length).toBeGreaterThan(MAX_REGIONS);
    expect(parseCampaign(body(many.map((code) => `geo:${code}`)))).toBeNull();
  });

  it("never lets the client claim a region in a serve request", () => {
    expect(parseServeRequest({ tags: ["lang:rust", "geo:DE"], themeKind: "dark", count: 1 })?.tags).toEqual(["lang:rust"]);
  });

  it("serves a region-targeted campaign only where it was bought", async () => {
    const store = createMemoryStore();
    await store.putCampaign({ campaignId: "camp-de", advertiserId: "adv-1", name: "DE", createdAt: 0, cpmMicros: 8_000_000n, budgetMicros: 1_000_000n, targetTags: ["lang:rust", "geo:DE"], status: "active" });
    await store.putCreative({ creativeId: "c-de", campaignId: "camp-de", advertiser: "Acme", headline: "Hallo", body: null, clickUrl: "https://acme.test/x", logoLight: "https://cdn.test/l.png", logoDark: "https://cdn.test/d.png", status: "approved" });
    let n = 0;
    const deps = { store, clock: { now: () => 5_000 }, ids: { next: (p: string) => `${p}-${++n}` }, random: () => 0 };

    const inGermany = await handleServe(deps, "u-1", { tags: ["lang:rust", "geo:DE"], themeKind: "dark", count: 1 });
    const elsewhere = await handleServe(deps, "u-2", { tags: ["lang:rust", "geo:US"], themeKind: "dark", count: 1 });
    const unknown = await handleServe(deps, "u-3", { tags: ["lang:rust"], themeKind: "dark", count: 1 });

    expect(inGermany.creatives.map((c) => c.creativeId)).toEqual(["c-de"]);
    expect(elsewhere.creatives.filter((c) => c.creativeId === "c-de")).toEqual([]);
    expect(unknown.creatives.filter((c) => c.creativeId === "c-de")).toEqual([]);
  });

  it("reads the edge country from Cloudflare cf.country even when cf-ipcountry header is absent, and proxies external creative logos", async () => {
    const store = createMemoryStore();
    await store.putCampaign({ campaignId: "camp-de", advertiserId: "adv-1", name: "DE", createdAt: 0, cpmMicros: 2_000_000n, budgetMicros: 1_000_000n, targetTags: ["geo:DE"], status: "active" });
    await store.putCreative({ creativeId: "c-de", campaignId: "camp-de", advertiser: "Acme", headline: "Hallo", body: null, clickUrl: "https://acme.test/x", logoLight: "https://cdn.acme.com/logo.png", logoDark: "https://cdn.acme.com/logo.png", status: "approved" });

    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const fakeFetch: typeof fetch = async () =>
      new Response(pngBytes, { status: 200, headers: { "content-type": "image/png" } });

    const handler = createFetchHandler({
      store,
      verifier: { verify: async () => ({ uid: "u-de", claims: {} }) },
      clock: { now: () => 5_000 },
      tagflow: { country: () => "DE" },
      adNetworks: { fetchImpl: fakeFetch },
    });

    const serveRes = await handler(new Request("https://adcode.bluethenics.com/v1/serve", {
      method: "POST",
      headers: { authorization: "Bearer tok", "content-type": "application/json" },
      body: JSON.stringify({ tags: [], themeKind: "dark", count: 1 }),
    }));
    expect(serveRes.status).toBe(200);
    const served = (await serveRes.json()) as { creatives: Array<{ creativeId: string; logoLight: string }> };
    expect(served.creatives).toHaveLength(1);
    expect(served.creatives[0]?.creativeId).toBe("c-de");
    expect(served.creatives[0]?.logoLight).toBe("https://adcode.bluethenics.com/assets/creative_c-de_light.png");

    const logoRes = await handler(new Request("https://adcode.bluethenics.com/assets/creative_c-de_light.png"));
    expect(logoRes.status).toBe(200);
    expect(logoRes.headers.get("content-type")).toBe("image/png");
  });

  it("allows creating a campaign without a bid (flat rate default)", () => {
    const parsed = parseCampaign({ name: "Flat campaign", budgetMicros: "10000000", targetTags: [] });
    expect(parsed).toEqual({
      name: "Flat campaign",
      cpmMicros: "2000000",
      budgetMicros: "10000000",
      targetTags: [],
    });
  });
});
