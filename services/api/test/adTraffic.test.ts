/**
 * Card proof and traffic rules (adTraffic.ts, 2026-12-06): a card pays only when the relay served
 * it, to the connection that claims it; headless browsers, hosting networks and crowded connections
 * are counted, and refused only once an administrator enforces the rule.
 */
import { describe, expect, it } from "vitest";
import {
  DEFAULT_TRAFFIC_SETTINGS, PROOF_TTL_MS, TRAFFIC_MESSAGE, assessTraffic, connectionHash, connectionOf, createMemoryCardProofStore,
  createMemoryTrafficSignalStore, impressionUuids, isHostingNetwork, parseTrafficSettings, type TrafficSettings,
} from "../src/adTraffic.ts";
import { createMemoryStore } from "../src/memoryStore.ts";
import { createFetchHandler } from "../src/fetchHandler.ts";
import { encryptAdNetworkKey } from "../src/adNetworkCrypto.ts";
import type { TokenVerifier } from "../src/auth.ts";
import type { AdNetworkConfig } from "../src/adNetworkConfig.ts";

const NOW = Date.UTC(2026, 11, 6, 12);
const UUID = "3f2a9c1e-5b7d-4e8f-9a0b-1c2d3e4f5a6b";

describe("connections", () => {
  it("keeps an IPv4 address whole and cuts IPv6 to its /64", () => {
    expect(connectionOf("203.0.113.9")).toBe("203.0.113.9");
    expect(connectionOf("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(connectionOf("2001:db8:abcd:12:1:2:3:4")).toBe("2001:db8:abcd:12::/64");
    expect(connectionOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(connectionOf("unknown")).toBeNull();
    expect(connectionOf("")).toBeNull();
    expect(connectionOf("not-an-ip")).toBeNull();
  });
  it("hashes a connection under a key, never as the address", () => {
    const one = connectionHash("203.0.113.9", "k1");
    expect(one).toMatch(/^[0-9a-f]{32}$/);
    expect(one).not.toContain("203");
    expect(connectionHash("203.0.113.9", "k1")).toBe(one);
    expect(connectionHash("203.0.113.9", "k2")).not.toBe(one);
    expect(connectionHash(null, "k1")).toBeNull();
    expect(connectionHash("203.0.113.9", "")).toBeNull();
  });
});

describe("hosting networks", () => {
  it("knows cloud providers by number or name, and leaves home and mobile networks alone", () => {
    expect(isHostingNetwork({ asn: 16509, org: "Amazon.com, Inc." })).toBe(true);
    expect(isHostingNetwork({ asn: 99999, org: "Hetzner Online GmbH" })).toBe(true);
    expect(isHostingNetwork({ asn: 12345, org: "Some VPS Hosting Ltd" })).toBe(true);
    expect(isHostingNetwork({ asn: 7922, org: "Comcast Cable Communications" })).toBe(false);
    expect(isHostingNetwork({ asn: 55836, org: "Reliance Jio Infocomm" })).toBe(false);
    expect(isHostingNetwork({ asn: 1, org: "Cloud Mobile Telecom" })).toBe(false);
    expect(isHostingNetwork(null)).toBe(false);
  });
});

describe("proof from relayed answers", () => {
  it("finds every impression uuid in an answer, however deep", () => {
    const answer = { ads: [{ impressionUuid: UUID, link: { impressionUuid: "aaaaaaaa-1111" } }], metadata: { impressionUuid: "bad id!" } };
    expect(impressionUuids(answer).sort()).toEqual(["aaaaaaaa-1111", UUID].sort());
    expect(impressionUuids(null)).toEqual([]);
    expect(impressionUuids({ ads: [] })).toEqual([]);
  });
});

describe("the settings", () => {
  it("start counting, never refusing", () => {
    expect(DEFAULT_TRAFFIC_SETTINGS).toEqual({ cardProof: "log", trafficRules: "log", sharedNetworkAccounts: 3 });
  });
  it("accept only the offered choices", () => {
    expect(parseTrafficSettings({ cardProof: "enforce", trafficRules: "off", sharedNetworkAccounts: 5 })).toEqual({ cardProof: "enforce", trafficRules: "off", sharedNetworkAccounts: 5 });
    expect(parseTrafficSettings({ cardProof: "block", trafficRules: "off", sharedNetworkAccounts: 5 })).toBeNull();
    expect(parseTrafficSettings({ cardProof: "log", trafficRules: "log", sharedNetworkAccounts: 0 })).toBeNull();
    expect(parseTrafficSettings({ cardProof: "log", trafficRules: "log", sharedNetworkAccounts: 2.5 })).toBeNull();
  });
});

describe("judging one claim", () => {
  function deps(settings: Partial<TrafficSettings> = {}) {
    const counts = new Map<string, number>();
    const proofs = createMemoryCardProofStore();
    const signals = createMemoryTrafficSignalStore();
    return {
      proofs, signals,
      deps: {
        settings: { ...DEFAULT_TRAFFIC_SETTINGS, ...settings },
        proofs, signals,
        bump: async (key: string, start: number) => { const k = `${key}@${start}`; counts.set(k, (counts.get(k) ?? 0) + 1); return counts.get(k)!; },
        sleep: async () => undefined,
      },
    };
  }
  const claim = (over: Partial<Parameters<typeof assessTraffic>[1]> = {}) => ({
    uid: "u1", network: "imprezia", cardUuid: UUID, networkHash: "a".repeat(32), userAgent: "node", edge: { asn: 7922, org: "Comcast Cable" }, now: NOW, ...over,
  });

  it("logs a card the relay never served, and pays it while only logging", async () => {
    const { deps: d, signals } = deps();
    expect(await assessTraffic(d, claim())).toEqual({ signals: ["unproven"], refuse: false, review: false });
    expect(signals.rows()).toEqual([{ uid: "u1", signal: "unproven", enforced: false, at: NOW }]);
  });
  it("refuses it once proof is enforced, and pays a served one", async () => {
    const { deps: d, proofs } = deps({ cardProof: "enforce" });
    expect((await assessTraffic(d, claim())).refuse).toBe(true);
    await proofs.witness({ network: "imprezia", uuids: [UUID], networkHash: "a".repeat(32), at: NOW - 60_000 });
    expect(await assessTraffic(d, claim())).toEqual({ signals: [], refuse: false, review: false });
  });
  it("refuses a served card claimed from another connection, or long after", async () => {
    const { deps: d, proofs } = deps({ cardProof: "enforce" });
    await proofs.witness({ network: "imprezia", uuids: [UUID], networkHash: "b".repeat(32), at: NOW });
    expect(await assessTraffic(d, claim())).toMatchObject({ signals: ["other-network"], refuse: true });
    expect(await assessTraffic(d, claim({ now: NOW + PROOF_TTL_MS + 1 }))).toMatchObject({ signals: ["unproven"], refuse: true });
  });
  it("waits once for a proof still being written", async () => {
    const { deps: d, proofs } = deps({ cardProof: "enforce" });
    const late = { ...d, sleep: async () => { await proofs.witness({ network: "imprezia", uuids: [UUID], networkHash: "a".repeat(32), at: NOW }); } };
    expect((await assessTraffic(late, claim())).refuse).toBe(false);
  });
  it("names headless browsers and hosting networks, but not the desktop app's own agent", async () => {
    const { deps: d, proofs } = deps();
    await proofs.witness({ network: "imprezia", uuids: [UUID], networkHash: "a".repeat(32), at: NOW });
    expect((await assessTraffic(d, claim({ userAgent: "Mozilla/5.0 HeadlessChrome/120" }))).signals).toEqual(["automation"]);
    expect((await assessTraffic(d, claim({ uid: "u2", edge: { asn: 14061, org: "DigitalOcean, LLC" } }))).signals).toEqual(["hosting"]);
    expect((await assessTraffic(d, claim({ uid: "u3", userAgent: "node" }))).signals).toEqual([]);
    expect((await assessTraffic(d, claim({ uid: "u4", userAgent: null, networkHash: null }))).signals).toEqual([]);
  });
  it("flags the account past the limit on one connection, once a day, and reviews it when enforced", async () => {
    const { deps: d, proofs } = deps({ trafficRules: "enforce", sharedNetworkAccounts: 2 });
    await proofs.witness({ network: "imprezia", uuids: [UUID], networkHash: "a".repeat(32), at: NOW });
    expect((await assessTraffic(d, claim({ uid: "a" }))).signals).toEqual([]);
    expect((await assessTraffic(d, claim({ uid: "b" }))).signals).toEqual([]);
    expect((await assessTraffic(d, claim({ uid: "a" }))).signals).toEqual([]); // same account again: not one more
    expect(await assessTraffic(d, claim({ uid: "c" }))).toEqual({ signals: ["shared-network"], refuse: true, review: true });
  });
  it("looks at nothing when a rule is off", async () => {
    const { deps: d } = deps({ cardProof: "off", trafficRules: "off" });
    expect((await assessTraffic(d, claim({ userAgent: "HeadlessChrome", edge: { asn: 16509, org: "Amazon" } }))).signals).toEqual([]);
  });
  it("fails open when the stores fail", async () => {
    const broken = {
      settings: { ...DEFAULT_TRAFFIC_SETTINGS, cardProof: "enforce" as const, trafficRules: "enforce" as const },
      proofs: { witness: async () => { throw new Error("db"); }, proof: async () => { throw new Error("db"); } },
      signals: { note: async () => { throw new Error("db"); }, summary: async () => { throw new Error("db"); } },
      bump: async () => { throw new Error("db"); },
      sleep: async () => undefined,
    };
    expect(await assessTraffic(broken, claim())).toEqual({ signals: [], refuse: false, review: false });
  });
});

describe("the earn route and the relay together", () => {
  const verifier: TokenVerifier = {
    async verify(token) {
      if (token === "boss") return { uid: "boss", claims: { email: "boss@example.com", email_verified: true } };
      return { uid: token, claims: { email: `${token}@example.com`, email_verified: true } };
    },
  };
  const imprezia: AdNetworkConfig = { id: "imprezia", name: "Imprezia", provider: "imprezia", enabled: true, priority: 10, viewPayoutMicros: "2000", clickPayoutMicros: "0", imprezia: { kind: "chat", id: "" } };
  const encryption = Buffer.alloc(32, 7).toString("base64");

  async function api(traffic: Partial<TrafficSettings> = {}) {
    const store = createMemoryStore();
    await store.addAdmin({ email: "boss@example.com", addedBy: "seed", addedAt: NOW });
    await store.adSafety!.put({ creativeReview: "auto", cardsNeedVerifiedEmail: false, traffic: { ...DEFAULT_TRAFFIC_SETTINGS, ...traffic } }, "test", 0);
    await store.adNetworks!.put(imprezia, "admin", NOW);
    await store.adNetworks!.putKey("imprezia", encryptAdNetworkKey("imprezia", "api_pub_live_key123", encryption));
    const fetchImpl = async () => new Response(JSON.stringify({ ads: [{ impressionUuid: UUID }] }), { status: 200, headers: { "content-type": "application/json" } });
    const handle = createFetchHandler({
      store, clock: { now: () => NOW }, verifier,
      adNetworks: { encryptionKeys: () => [encryption], fetchImpl: fetchImpl as unknown as typeof fetch },
      siteOrigin: "https://api.example.com",
    });
    return { store, handle };
  }
  const earn = (ip: string, uid = "u9") => new Request("https://api.example.com/v1/sponsored/earn", {
    method: "POST",
    headers: { authorization: `Bearer ${uid}`, "content-type": "application/json", "cf-connecting-ip": ip, "user-agent": "node" },
    body: JSON.stringify({ network: "imprezia", slotId: `slot_imp_${UUID}`, conversationId: "c1" }),
  });
  const serve = (ip: string) => new Request("https://api.example.com/v1/imprezia/v1/monetize/append", {
    method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": ip }, body: JSON.stringify({ request: "q", response: "a" }),
  });

  it("refuses a made-up card when proof is enforced, and pays the one the relay served to that connection", async () => {
    const { handle } = await api({ cardProof: "enforce" });
    expect(await (await handle(earn("198.51.100.4"))).json()).toEqual({ credited: false, reason: "traffic", message: TRAFFIC_MESSAGE });
    expect((await handle(serve("198.51.100.4"))).status).toBe(200);
    expect(await (await handle(earn("198.51.100.4"))).json()).toEqual({ credited: true, micros: "2000" });
  });

  it("refuses a served card claimed from a different connection", async () => {
    const { handle } = await api({ cardProof: "enforce" });
    await handle(serve("198.51.100.4"));
    expect(((await (await handle(earn("192.0.2.77"))).json()) as { reason: string }).reason).toBe("traffic");
  });

  it("pays while only logging, and shows the administrator what it would have refused", async () => {
    const { handle } = await api();
    expect(await (await handle(earn("198.51.100.4"))).json()).toEqual({ credited: true, micros: "2000" });
    const read = await (await handle(new Request("https://api.example.com/v1/admin/ad-safety", { headers: { authorization: "Bearer boss" } }))).json() as {
      settings: { traffic: TrafficSettings }; traffic: { bySignal: Record<string, { last1d: number; enforced7d: number }>; checked1d: number };
    };
    expect(read.settings.traffic).toEqual(DEFAULT_TRAFFIC_SETTINGS);
    expect(read.traffic.bySignal["unproven"]).toMatchObject({ last1d: 1, enforced7d: 0 });
    expect(read.traffic.checked1d).toBe(1);
  });

  it("lets an administrator enforce the rules, and keeps them when an older page saves", async () => {
    const { handle } = await api();
    const put = (body: unknown) => handle(new Request("https://api.example.com/v1/admin/ad-safety", { method: "PUT", headers: { authorization: "Bearer boss", "content-type": "application/json" }, body: JSON.stringify(body) }));
    const saved = await (await put({ creativeReview: "auto", cardsNeedVerifiedEmail: false, traffic: { cardProof: "enforce", trafficRules: "log", sharedNetworkAccounts: 4 } })).json() as { settings: { traffic: TrafficSettings } };
    expect(saved.settings.traffic).toEqual({ cardProof: "enforce", trafficRules: "log", sharedNetworkAccounts: 4 });
    const older = await (await put({ creativeReview: "all", cardsNeedVerifiedEmail: true })).json() as { settings: { traffic: TrafficSettings } };
    expect(older.settings.traffic.cardProof).toBe("enforce");
    expect((await put({ creativeReview: "all", cardsNeedVerifiedEmail: true, traffic: { cardProof: "maybe" } })).status).toBe(400);
  });

  it("puts the account past the shared-connection limit into the earnings review", async () => {
    const { store, handle } = await api({ trafficRules: "enforce", sharedNetworkAccounts: 1 });
    await handle(serve("198.51.100.4"));
    expect(((await (await handle(earn("198.51.100.4", "first"))).json()) as { credited: boolean }).credited).toBe(true);
    const second = await (await handle(earn("198.51.100.4", "second"))).json() as { reason: string };
    expect(second.reason).toBe("review");
    expect((await store.earningReviews!.get("second"))?.reasons).toContain("shared-network");
  });
});
