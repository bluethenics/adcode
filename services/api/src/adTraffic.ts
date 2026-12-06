/**
 * Traffic checks on partner-card pay (2026-12-06): proof that a card was served, and signs of
 * scripted or farmed traffic, all decided on the server.
 *
 * The guards before this one (adIntegrity.ts, earningReview.ts, the 3-a-minute pace and the daily
 * cap) bound how much one account can claim. None of them asked whether a claimed card was ever
 * served: a card id was the app's word, so a signed-in script could post made-up `slot_imp_` ids
 * until the caps stopped it, and ten verified accounts behind one connection each earned the full
 * cap. This file closes both, and watches for automation:
 *
 *  - Proof (`cardProof`). Imprezia's server mints a per-serve `impressionUuid` into every monetize
 *    and display answer, and those answers pass through ADCode's own relay (impreziaProxy.ts). The
 *    relay writes down each uuid it relayed and a keyed hash of the network it went to. A claim
 *    is proven when its uuid was relayed in the last PROOF_TTL_MS; it is "other-network" when it
 *    went to a different connection than the claim comes from (a harvested id). Nobody can mint a
 *    uuid the relay will have seen without asking Imprezia for an ad, which is a real serve.
 *  - Automation (`trafficRules`). A claim whose user agent names a headless or driven browser
 *    (the same list the website analytics drops), or that arrives from a hosting provider's
 *    network rather than a home or mobile one (Cloudflare's `asOrganization`, plus a short list
 *    of hosting ASNs).
 *  - Shared network (`trafficRules`). More than `sharedNetworkAccounts` different accounts earning
 *    from one connection (exact IPv4, or the /64 of an IPv6 address) in a UTC day. Exact rather
 *    than a /24: a /24 is a carrier NAT, a campus, an office.
 *
 * Every rule has three modes, set in Admin > Ads > Ad safety: "off", "log" (the default: the
 * claim pays as before and the signal is counted, so the administrator sees what a rule WOULD
 * refuse before it refuses anything) and "enforce" (the claim pays nothing; a shared network
 * also puts the new account in the earnings review). The desktop app's earn call comes from its
 * main process, whose user agent is not a browser's, so no rule refuses a missing or non-browser
 * agent - only the ones that say what they are.
 *
 * Addresses are never stored: only an HMAC of the connection under a server key, cut to 32 hex
 * characters, which cannot be turned back into an address without that key.
 *
 * Fails open: a store error or a missing table counts nothing and refuses nothing, like
 * earningReview.ts. The existing caps still bound the damage while the database is away.
 */
import { createHmac } from "node:crypto";
import { isAutomatedAgent } from "./websiteAnalytics.ts";

export type TrafficMode = "off" | "log" | "enforce";
export const TRAFFIC_MODES: readonly TrafficMode[] = ["off", "log", "enforce"];

export const TRAFFIC_SIGNALS = ["unproven", "other-network", "automation", "hosting", "shared-network"] as const;
export type TrafficSignal = (typeof TRAFFIC_SIGNALS)[number];

/** Which setting decides each signal. */
export const SIGNAL_RULE: Record<TrafficSignal, "cardProof" | "trafficRules"> = {
  unproven: "cardProof",
  "other-network": "cardProof",
  automation: "trafficRules",
  hosting: "trafficRules",
  "shared-network": "trafficRules",
};

export const SIGNAL_LABEL: Record<TrafficSignal, string> = {
  unproven: "Card id the relay never served",
  "other-network": "Card served to a different connection",
  automation: "Headless or driven browser",
  hosting: "From a hosting or cloud network",
  "shared-network": "Too many earning accounts on one connection",
};

/** What a refused claim is told. Plain, and deliberately not which rule refused it. */
export const TRAFFIC_MESSAGE = "This card could not be confirmed, so it did not pay. Cards pay when they are shown in ADCode on your own connection.";

/** A relayed uuid proves a claim for this long: a card is claimed seconds after it shows. */
export const PROOF_TTL_MS = 30 * 60_000;
/** Default for `sharedNetworkAccounts`: the fourth earning account on one connection in a day. */
export const SHARED_NETWORK_ACCOUNTS = 3;
/** How long a claim waits once for a proof still on its way (the relay's answer and the claim race). */
export const PROOF_RETRY_MS = 1_500;

export interface TrafficSettings {
  readonly cardProof: TrafficMode;
  readonly trafficRules: TrafficMode;
  readonly sharedNetworkAccounts: number;
}
export const DEFAULT_TRAFFIC_SETTINGS: TrafficSettings = { cardProof: "log", trafficRules: "log", sharedNetworkAccounts: SHARED_NETWORK_ACCOUNTS };

export interface CardProof { readonly networkHash: string; readonly at: number }

export interface CardProofStore {
  /** Notes uuids the relay relayed to a connection. Ignores ones already noted. */
  witness(input: { network: string; uuids: readonly string[]; networkHash: string; at: number }): Promise<void>;
  proof(network: string, uuid: string): Promise<CardProof | null>;
}

export interface TrafficSignalRow { readonly uid: string; readonly signal: TrafficSignal; readonly enforced: boolean; readonly at: number }
export interface TrafficSummary {
  readonly bySignal: Readonly<Record<string, { readonly last1d: number; readonly last7d: number; readonly enforced7d: number }>>;
  /** Accounts with the most signals in the last week. */
  readonly topAccounts: ReadonlyArray<{ readonly uid: string; readonly signals: number; readonly last: number; readonly kinds: readonly string[] }>;
  /** Claims checked in the last day, for a share. */
  readonly checked1d: number;
  readonly countedAt: number;
}
export interface TrafficSignalStore {
  note(rows: readonly TrafficSignalRow[], checked: boolean, at: number): Promise<void>;
  summary(now: number): Promise<TrafficSummary>;
}

/* ── Connections ─────────────────────────────────────────────────────────── */

/** The connection a request comes from: an exact IPv4 address, or the /64 of an IPv6 one. */
export function connectionOf(ip: string | null | undefined): string | null {
  const raw = (ip ?? "").trim();
  if (raw === "" || raw === "unknown") return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(raw)) return raw;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(raw);
  if (mapped !== null) return mapped[1]!;
  if (!raw.includes(":")) return null;
  // Expand "::" so the first four groups are the /64.
  const [head = "", tail = ""] = raw.toLowerCase().split("::");
  const left = head === "" ? [] : head.split(":");
  const right = raw.includes("::") ? (tail === "" ? [] : tail.split(":")) : [];
  const groups = raw.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return `${groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** A keyed hash of a connection: comparable, countable, and not an address. */
export function connectionHash(connection: string | null, key: string): string | null {
  if (connection === null || key === "") return null;
  return createHmac("sha256", key).update(`adcode-connection:${connection}`).digest("hex").slice(0, 32);
}

/* ── Hosting networks ────────────────────────────────────────────────────── */

/** Words in an AS organisation's name that mean servers rather than people. */
const HOSTING_NAME = /\b(hosting|host|datacenter|data center|data-center|server|servers|vps|cloud|colo|colocation|amazon|aws|google llc|microsoft corporation|azure|digitalocean|linode|akamai|ovh|hetzner|vultr|contabo|leaseweb|choopa|oracle|alibaba|tencent|scaleway|m247|datacamp|psychz|quadranet|hostwinds|ionos|godaddy|cloudflare)\b/i;
/** Hosting ASNs whose names do not say so. Amazon, Google Cloud, Microsoft, DigitalOcean, OVH, Hetzner, Linode, Vultr, Oracle, Alibaba, Tencent, Contabo, Leaseweb, M247, Datacamp. */
const HOSTING_ASNS = new Set([16509, 14618, 396982, 15169, 8075, 14061, 16276, 24940, 63949, 20473, 31898, 45102, 132203, 51167, 60781, 9009, 60068]);
/**
 * Consumer networks a hosting word would wrongly catch: Google Fi and Starlink sit in no list
 * above, but "cloud" or "host" appear in some mobile carriers' names. Matched first.
 */
const CONSUMER_NAME = /\b(mobile|wireless|telecom|telekom|cellular|broadband|cable|fiber|fibre|starlink|comcast|verizon|vodafone|orange|airtel|jio|t-mobile|telefonica|claro|movistar)\b/i;

export function isHostingNetwork(edge: { readonly asn?: number | null; readonly org?: string | null } | null | undefined): boolean {
  if (edge === null || edge === undefined) return false;
  const org = edge.org ?? "";
  if (org !== "" && CONSUMER_NAME.test(org)) return false;
  if (typeof edge.asn === "number" && HOSTING_ASNS.has(edge.asn)) return true;
  return org !== "" && HOSTING_NAME.test(org);
}

/* ── Proof from relayed answers ──────────────────────────────────────────── */

const UUID = /^[0-9A-Fa-f-]{8,55}$/;

/** Every `impressionUuid` in an ad answer from Imprezia, at most `limit`. */
export function impressionUuids(answer: unknown, limit = 20): string[] {
  const found = new Set<string>();
  const walk = (value: unknown, depth: number): void => {
    if (found.size >= limit || depth > 8 || value === null || typeof value !== "object") return;
    if (Array.isArray(value)) { for (const item of value) walk(item, depth + 1); return; }
    for (const [key, inner] of Object.entries(value as Record<string, unknown>)) {
      if (key === "impressionUuid" && typeof inner === "string" && UUID.test(inner)) found.add(inner);
      else walk(inner, depth + 1);
    }
  };
  walk(answer, 0);
  return [...found];
}

/* ── The decision ────────────────────────────────────────────────────────── */

export interface TrafficClaim {
  readonly uid: string;
  /** The paying network and the card's own id at it (an Imprezia uuid without `slot_imp_`). */
  readonly network: string;
  readonly cardUuid: string | null;
  readonly networkHash: string | null;
  readonly userAgent: string | null;
  readonly edge: { readonly asn?: number | null; readonly org?: string | null } | null;
  readonly now: number;
}

export interface TrafficDeps {
  readonly settings: TrafficSettings;
  readonly proofs?: CardProofStore;
  readonly signals?: TrafficSignalStore;
  /** Counts in a window and answers the new count (store.bumpRequestCount). */
  readonly bump: (key: string, windowStart: number) => Promise<number>;
  /** Waits; injected so tests do not. */
  readonly sleep?: (ms: number) => Promise<void>;
}

export interface TrafficVerdict {
  readonly signals: readonly TrafficSignal[];
  /** Pay nothing for this claim. */
  readonly refuse: boolean;
  /** Put the account in the earnings review (a shared network, enforced). */
  readonly review: boolean;
}

const DAY_MS = 86_400_000;

async function readProof(deps: TrafficDeps, claim: TrafficClaim): Promise<CardProof | null | "unknown"> {
  if (deps.proofs === undefined || claim.cardUuid === null) return "unknown";
  try {
    const first = await deps.proofs.proof(claim.network, claim.cardUuid);
    if (first !== null) return first;
    // The relay may still be writing the answer this card came in.
    await (deps.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(PROOF_RETRY_MS);
    return await deps.proofs.proof(claim.network, claim.cardUuid);
  } catch {
    return "unknown";
  }
}

/**
 * Looks at one claim. Pure apart from the injected stores; never throws. A rule in "off" mode is
 * not even looked at; "log" counts; "enforce" counts and refuses.
 */
export async function assessTraffic(deps: TrafficDeps, claim: TrafficClaim): Promise<TrafficVerdict> {
  const { settings } = deps;
  const found: TrafficSignal[] = [];

  if (settings.cardProof !== "off") {
    const proof = await readProof(deps, claim);
    if (proof === null || (proof !== "unknown" && claim.now - proof.at > PROOF_TTL_MS)) found.push("unproven");
    else if (proof !== "unknown" && claim.networkHash !== null && proof.networkHash !== claim.networkHash) found.push("other-network");
  }

  if (settings.trafficRules !== "off") {
    if (isAutomatedAgent(claim.userAgent)) found.push("automation");
    if (isHostingNetwork(claim.edge)) found.push("hosting");
    if (claim.networkHash !== null) {
      try {
        const dayStart = Math.floor(claim.now / DAY_MS) * DAY_MS;
        // Judged once per account, connection and day, at its first claim there: one more account
        // on it. When enforced, that claim puts the account in the earnings review, whose hold then
        // refuses the rest of its claims, so later claims need not be judged again.
        const mine = await deps.bump(`earn-net:${claim.networkHash}:${claim.uid}`, dayStart);
        if (mine === 1 && (await deps.bump(`earn-net-accounts:${claim.networkHash}`, dayStart)) > settings.sharedNetworkAccounts) found.push("shared-network");
      } catch { /* fails open */ }
    }
  }

  const enforced = (signal: TrafficSignal): boolean => settings[SIGNAL_RULE[signal]] === "enforce";
  const refuse = found.some(enforced);
  const verdict: TrafficVerdict = { signals: found, refuse, review: found.includes("shared-network") && enforced("shared-network") };

  if (deps.signals !== undefined) {
    try {
      await deps.signals.note(found.map((signal) => ({ uid: claim.uid, signal, enforced: enforced(signal), at: claim.now })), true, claim.now);
    } catch { /* counting never stops a card */ }
  }
  return verdict;
}

/* ── Settings ────────────────────────────────────────────────────────────── */

export function parseTrafficSettings(raw: unknown): TrafficSettings | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const { cardProof, trafficRules, sharedNetworkAccounts } = raw as Record<string, unknown>;
  if (!TRAFFIC_MODES.includes(cardProof as TrafficMode) || !TRAFFIC_MODES.includes(trafficRules as TrafficMode)) return null;
  if (typeof sharedNetworkAccounts !== "number" || !Number.isInteger(sharedNetworkAccounts) || sharedNetworkAccounts < 1 || sharedNetworkAccounts > 50) return null;
  return { cardProof: cardProof as TrafficMode, trafficRules: trafficRules as TrafficMode, sharedNetworkAccounts };
}

/* ── In memory, for tests and the local server ───────────────────────────── */

export function createMemoryCardProofStore(): CardProofStore & { readonly size: () => number } {
  const rows = new Map<string, CardProof>();
  return {
    size: () => rows.size,
    async witness({ network, uuids, networkHash, at }) {
      for (const uuid of uuids) if (!rows.has(`${network}:${uuid}`)) rows.set(`${network}:${uuid}`, { networkHash, at });
    },
    async proof(network, uuid) { return rows.get(`${network}:${uuid}`) ?? null; },
  };
}

export function createMemoryTrafficSignalStore(): TrafficSignalStore & { readonly rows: () => readonly TrafficSignalRow[] } {
  const rows: TrafficSignalRow[] = [];
  const checks: number[] = [];
  return {
    rows: () => rows,
    async note(next, checked, at) { rows.push(...next); if (checked) checks.push(at); },
    async summary(now) {
      const bySignal: Record<string, { last1d: number; last7d: number; enforced7d: number }> = {};
      const accounts = new Map<string, { signals: number; last: number; kinds: Set<string> }>();
      for (const row of rows) {
        if (row.at <= now - 7 * DAY_MS) continue;
        const one = bySignal[row.signal] ?? { last1d: 0, last7d: 0, enforced7d: 0 };
        bySignal[row.signal] = { last1d: one.last1d + (row.at > now - DAY_MS ? 1 : 0), last7d: one.last7d + 1, enforced7d: one.enforced7d + (row.enforced ? 1 : 0) };
        const account = accounts.get(row.uid) ?? { signals: 0, last: 0, kinds: new Set<string>() };
        account.signals += 1; account.last = Math.max(account.last, row.at); account.kinds.add(row.signal);
        accounts.set(row.uid, account);
      }
      const topAccounts = [...accounts.entries()].sort((a, b) => b[1].signals - a[1].signals).slice(0, 20)
        .map(([uid, account]) => ({ uid, signals: account.signals, last: account.last, kinds: [...account.kinds] }));
      return { bySignal, topAccounts, checked1d: checks.filter((at) => at > now - DAY_MS).length, countedAt: now };
    },
  };
}
