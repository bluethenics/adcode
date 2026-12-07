/**
 * Abuse guard: flags for accounts that look farmed, temporary or lasting bans, and email-domain
 * blocks (2026-12-07, migration 20261207120000).
 *
 * Why. One person made many accounts on one custom email domain to farm free AI and promotions.
 * The earlier guards (earningReview.ts, adTraffic.ts) watch ad earnings only; nothing looked at
 * sign-ups, and the only ban was the permanent `users.status` switch on Admin > Users.
 *
 * What it does:
 *
 *  - The gate (`readStanding`). Every signed-in request reads the account's own ban and its email
 *    domain's block in one call, in parallel with the user row (auth.ts), so a ban applies to the
 *    next request and ends on its own the moment `until` passes - no job has to run for either.
 *    A banned account gets the same refusal as a permanent ban (accountBan.ts): nothing that
 *    needs the account, free AI, promotions and earnings included, with the end date said.
 *    Bans live in their own table, so no write of the users row (ensureUser, the verification
 *    gates) can undo one. Administrators are never refused by either.
 *  - Detection (`abuse_scan` in SQL, every ten minutes and on "Scan now"): many sign-ups on one
 *    custom domain in a day, many accounts first seen on one network connection in a day, free
 *    AI or a promotion used minutes after signing up, and what the earnings review and the card
 *    traffic rules already found. Each flag keeps a reason, evidence counts and times; never an
 *    address, only a domain and a keyed hash of the connection.
 *  - Automatic bans, off by default: when switched on, accounts with an open sign-up burst flag
 *    are banned for `autoBanHours`. An administrator's unban stands for 30 days.
 *  - The verification gate (`verificationGate`): a throwaway inbox cannot be verified, and one
 *    connection may ask for so many links an hour and verify so many new accounts a day. Firebase
 *    owns sign-up itself, so this is where a new account first becomes worth anything here.
 *
 * Fails open: a database without the migration answers "nobody is banned" and records nothing,
 * so this code can ship before it. The permanent ban still works either way.
 */
import { adNetworkEncryptionKeys } from "./adNetworkCrypto.ts";
import { connectionHash, connectionOf } from "./adTraffic.ts";
import { emailDomain, isDisposable, isPublicMailbox } from "./earningReview.ts";

/* ── Kinds and settings ──────────────────────────────────────────────────── */

export const ABUSE_FLAG_KINDS = ["domain-burst", "connection-burst", "fast-start", "earning-review", "ad-traffic", "disposable-email", "verify-burst"] as const;
export type AbuseFlagKind = (typeof ABUSE_FLAG_KINDS)[number];

export const FLAG_LABEL: Record<AbuseFlagKind, string> = {
  "domain-burst": "Many sign-ups on one email domain",
  "connection-burst": "Many accounts on one network connection",
  "fast-start": "Free AI or a promotion used minutes after sign-up",
  "earning-review": "Held in the earnings review",
  "ad-traffic": "Suspicious sponsored-card claims",
  "disposable-email": "Tried to verify a throwaway inbox",
  "verify-burst": "Too many verifications from one connection",
};

/** Flags an automatic ban may act on. A fast start alone is what keen people do too. */
export const AUTO_BAN_KINDS: readonly AbuseFlagKind[] = ["domain-burst", "connection-burst", "verify-burst"];

export interface AbuseSettings {
  /** Ban accounts with an open sign-up burst flag on their own. Off until an administrator turns it on. */
  readonly autoBan: boolean;
  readonly autoBanHours: number;
  /** Sign-ups on one custom domain in 24 hours that make a domain burst. */
  readonly domainSignups24h: number;
  /** Accounts first seen on one connection in 24 hours that make a connection burst. */
  readonly connectionAccounts24h: number;
  /** Minutes after sign-up within which free AI or a promotion counts as a fast start. */
  readonly fastStartMinutes: number;
  /** Verification links one connection may ask for in an hour. */
  readonly verifySendsPerHour: number;
  /** New accounts one connection may verify in 24 hours. */
  readonly newAccountsPerConnection: number;
  readonly updatedAt: number | null;
  readonly updatedBy: string | null;
  readonly lastScanAt: number | null;
  readonly lastScan: ScanResult | null;
}

export const DEFAULT_ABUSE_SETTINGS: AbuseSettings = {
  autoBan: false, autoBanHours: 72, domainSignups24h: 5, connectionAccounts24h: 5, fastStartMinutes: 10,
  verifySendsPerHour: 10, newAccountsPerConnection: 5, updatedAt: null, updatedBy: null, lastScanAt: null, lastScan: null,
};

export type AbuseSettingsChange = Pick<AbuseSettings, "autoBan" | "autoBanHours" | "domainSignups24h" | "connectionAccounts24h" | "fastStartMinutes" | "verifySendsPerHour" | "newAccountsPerConnection">;

/** The same bounds the table's checks hold. */
const SETTING_BOUNDS: Record<Exclude<keyof AbuseSettingsChange, "autoBan">, readonly [number, number]> = {
  autoBanHours: [1, 8760], domainSignups24h: [2, 1000], connectionAccounts24h: [2, 1000], fastStartMinutes: [1, 1440],
  verifySendsPerHour: [1, 1000], newAccountsPerConnection: [1, 1000],
};

export function parseAbuseSettings(raw: unknown): AbuseSettingsChange | null {
  if (!isRecord(raw) || typeof raw["autoBan"] !== "boolean") return null;
  const out: Record<string, number | boolean> = { autoBan: raw["autoBan"] };
  for (const [key, [min, max]] of Object.entries(SETTING_BOUNDS)) {
    const value = raw[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) return null;
    out[key] = value;
  }
  return out as unknown as AbuseSettingsChange;
}

/* ── Standing ────────────────────────────────────────────────────────────── */

export type BanSource = "admin" | "domain" | "auto";

export interface AccountStanding {
  readonly ban: { readonly until: number | null; readonly reason: string; readonly source: BanSource } | null;
  readonly domain: { readonly domain: string; readonly until: number | null; readonly reason: string } | null;
}

export const CLEAR_STANDING: AccountStanding = { ban: null, domain: null };

/** Whether a standing refuses the account, and until when (null: until lifted). */
export function refusal(standing: AccountStanding): { readonly until: number | null } | null {
  const ends = [standing.ban, standing.domain].filter((entry): entry is NonNullable<typeof entry> => entry !== null).map((entry) => entry.until);
  if (ends.length === 0) return null;
  return { until: ends.includes(null) ? null : Math.max(...(ends as number[])) };
}

/* ── Store ───────────────────────────────────────────────────────────────── */

export interface AbuseFlagInput {
  readonly uid: string;
  readonly kind: AbuseFlagKind;
  readonly reason: string;
  readonly domain: string | null;
  readonly connection: string | null;
  readonly evidence: Readonly<Record<string, number>>;
  readonly now: number;
}

export interface ScanResult { readonly expired: number; readonly domainsExpired: number; readonly flagged: number; readonly autoBanned: number; readonly at: number }

export interface AbuseFlagRow {
  readonly uid: string; readonly kind: AbuseFlagKind; readonly reason: string; readonly domain: string | null; readonly connection: string | null;
  readonly evidence: Readonly<Record<string, number>>; readonly firstAt: number; readonly lastAt: number;
  readonly email: string | null; readonly signedUpAt: number | null; readonly verified: boolean; readonly banned: boolean;
}
export interface AbuseGroup { readonly accounts: number; readonly banned: number; readonly kinds: readonly AbuseFlagKind[]; readonly lastAt: number }
export interface AbuseDomainGroup extends AbuseGroup { readonly domain: string; readonly blocked: boolean; readonly publicMailbox: boolean }
export interface AbuseConnectionGroup extends AbuseGroup { readonly connection: string; readonly domains: number }
export interface AbuseBanRow {
  readonly uid: string; readonly email: string | null; readonly until: number | null; readonly reason: string; readonly source: BanSource;
  readonly domain: string | null; readonly bannedBy: string; readonly bannedByEmail: string | null; readonly bannedAt: number;
}
export interface BlockedDomainRow {
  readonly domain: string; readonly until: number | null; readonly reason: string; readonly blockedBy: string;
  readonly blockedByEmail: string | null; readonly blockedAt: number; readonly accounts: number;
}
export const ABUSE_ACTIONS = ["ban", "unban", "block-domain", "unblock-domain", "dismiss", "auto-ban", "expire", "expire-domain", "settings"] as const;
export type AbuseActionKind = (typeof ABUSE_ACTIONS)[number];
export interface AbuseActionRow {
  readonly id: number; readonly at: number; readonly actor: string; readonly actorEmail: string | null; readonly action: AbuseActionKind;
  readonly subjectUid: string | null; readonly subjectEmail: string | null; readonly subjectDomain: string | null;
  readonly reason: string | null; readonly until: number | null; readonly affected: number;
}
export interface AbuseOverview {
  readonly settings: AbuseSettings;
  /** Over every open flag of the last 7 days, while `flags` lists at most 1,000 of them. */
  readonly totals: { readonly flaggedAccounts: number; readonly unsuspended: number };
  readonly flags: readonly AbuseFlagRow[];
  readonly byDomain: readonly AbuseDomainGroup[];
  readonly byConnection: readonly AbuseConnectionGroup[];
  readonly bans: readonly AbuseBanRow[];
  readonly domains: readonly BlockedDomainRow[];
  readonly actions: readonly AbuseActionRow[];
  readonly countedAt: number;
}

export interface AbuseStore {
  standing(uid: string, domain: string | null, now: number): Promise<AccountStanding>;
  /** Notes the connection an account came from; answers how many accounts were first seen on it in the last day. */
  noteConnection(uid: string, connection: string, now: number): Promise<number>;
  flag(input: AbuseFlagInput): Promise<void>;
  /** Answers how many accounts were banned: administrators, the actor and unknown or deleted accounts are skipped. */
  ban(input: { uids: readonly string[]; until: number | null; reason: string; source: BanSource; domain: string | null; actor: string; now: number }): Promise<number>;
  unban(uid: string, actor: string, now: number): Promise<boolean>;
  /** Answers how many accounts were banned with it. Throws `DomainRefused` for a public mailbox or an administrator's domain. */
  blockDomain(input: { domain: string; until: number | null; reason: string; actor: string; now: number; banAccounts: boolean }): Promise<number>;
  unblockDomain(input: { domain: string; actor: string; now: number; liftBans: boolean }): Promise<number>;
  dismiss(uid: string, actor: string, now: number): Promise<number>;
  settings(): Promise<AbuseSettings>;
  putSettings(next: AbuseSettingsChange, actor: string, now: number): Promise<void>;
  scan(now: number): Promise<ScanResult>;
  overview(now: number): Promise<AbuseOverview>;
}

export class DomainRefused extends Error {
  readonly why: "public-domain" | "admin-domain";
  constructor(why: "public-domain" | "admin-domain") {
    super(why === "public-domain" ? "Public mailbox providers like Gmail can't be blocked: ban the accounts one by one." : "An administrator's email is on this domain, so it can't be blocked.");
    this.name = "DomainRefused";
    this.why = why;
  }
}

/** The account's standing, or clear when it cannot be read: a missing table never locks anybody out. */
export async function readStanding(store: AbuseStore | undefined, uid: string, email: string | null | undefined, now: number): Promise<AccountStanding> {
  if (store === undefined) return CLEAR_STANDING;
  try { return await store.standing(uid, emailDomain(email), now); } catch { return CLEAR_STANDING; }
}

export async function readAbuseSettings(store: AbuseStore | undefined): Promise<AbuseSettings> {
  if (store === undefined) return DEFAULT_ABUSE_SETTINGS;
  try { return await store.settings(); } catch { return DEFAULT_ABUSE_SETTINGS; }
}

/**
 * Whether a Worker that is not the API must refuse this account (apps/web/worker.ts, for the
 * projects relay and the collab relay): the permanent ban, or a ban or domain block in force now.
 */
export async function accountStatusOf(
  store: { getUser(uid: string): Promise<{ status: string; email?: string } | null>; isAdmin(email: string): Promise<boolean>; abuse?: AbuseStore },
  uid: string,
  now: number,
): Promise<"active" | "banned"> {
  const user = await store.getUser(uid);
  if (user === null) return "active";
  if (user.status === "banned") return "banned";
  if (user.status === "deleted") return "active";
  const standing = await readStanding(store.abuse, uid, user.email, now);
  if (refusal(standing) === null) return "active";
  if (user.email !== undefined && await store.isAdmin(user.email.toLowerCase()).catch(() => false)) return "active";
  return "banned";
}

/* ── Admin requests ──────────────────────────────────────────────────────── */

export const REASON_MAX = 300;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
/** Hours an administrator can choose; null is "until lifted". */
export const BAN_HOURS = [1, 24, 72, 168, 720] as const;

export function normalizeDomain(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const domain = raw.trim().toLowerCase().replace(/^@/, "").replace(/\.$/, "");
  return domain.length <= 253 && /^[a-z0-9.-]+\.[a-z0-9-]{2,}$/.test(domain) && !domain.includes("..") ? domain : null;
}

function parseHours(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 8760) return raw;
  return undefined;
}

function parseReason(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const reason = raw.trim().replace(/\s+/g, " ");
  return reason.length >= 1 && reason.length <= REASON_MAX ? reason : null;
}

/** `{ uids: [...] | uid, hours: number | null, reason }` - one account or several, for a time or until lifted. */
export function parseBanRequest(raw: unknown): { uids: string[]; hours: number | null; reason: string } | null {
  if (!isRecord(raw)) return null;
  const list = Array.isArray(raw["uids"]) ? raw["uids"] : typeof raw["uid"] === "string" ? [raw["uid"]] : null;
  if (list === null || list.length === 0 || list.length > 500 || !list.every((uid) => typeof uid === "string" && UID.test(uid))) return null;
  const hours = parseHours(raw["hours"]);
  const reason = parseReason(raw["reason"]);
  if (hours === undefined || reason === null) return null;
  return { uids: [...new Set(list as string[])], hours, reason };
}

export function parseDomainBlock(raw: unknown): { domain: string; hours: number | null; reason: string; banAccounts: boolean } | null {
  if (!isRecord(raw)) return null;
  const domain = normalizeDomain(raw["domain"]);
  const hours = parseHours(raw["hours"]);
  const reason = parseReason(raw["reason"]);
  if (domain === null || hours === undefined || reason === null) return null;
  return { domain, hours, reason, banAccounts: raw["banAccounts"] !== false };
}

/** Why a domain cannot be blocked, before the database is asked. */
export function domainRefusal(domain: string): DomainRefused | null {
  return isPublicMailbox(domain) ? new DomainRefused("public-domain") : null;
}

/* ── The verification gate ───────────────────────────────────────────────── */

export const DISPOSABLE_MESSAGE = "Free AI needs a permanent email address, and this one is from a throwaway inbox service, so it can't be verified. Sign in with another address, or use your own API key or an installed coding CLI, which need no verification.";
export const VERIFY_RATE_MESSAGE = "Too many verification links were asked for from this network in the last hour. Try again later.";
export const NEW_ACCOUNTS_MESSAGE = "Too many new ADCode accounts were verified from this network today, so this one has to wait. Try again tomorrow, or use your own API key or an installed coding CLI in the meantime.";

export interface GateRefusal { readonly status: 403 | 429; readonly code: "disposable-email" | "verify-rate-limited" | "too-many-accounts"; readonly message: string; readonly retryAfter: number }

/** The key connections are hashed under: the card traffic rules' key (server.ts trafficKey), so one network hashes alike in both. */
export function defaultConnectionKey(): string {
  return process.env["AD_TRAFFIC_KEY"]?.trim() || (adNetworkEncryptionKeys()[0] ?? "");
}

/** The connection a request came from, as Cloudflare saw it. */
export function requestIp(headers: { get(name: string): string | null }): string | null {
  return headers.get("cf-connecting-ip") ?? headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
}

/**
 * Whether this account may be sent a verification link now. Null: go ahead.
 *
 * Called just before a link is sent, by both places that send one (accountVerification.ts and
 * the included-AI gate in tagflow.ts). Fails open on any store error except the throwaway check,
 * which needs no store.
 */
export async function verificationGate(input: {
  readonly store: { abuse?: AbuseStore; bumpRequestCount(uid: string, windowStart: number): Promise<number> };
  readonly uid: string;
  readonly email: string;
  readonly ip: string | null;
  readonly key: string;
  readonly now: number;
}): Promise<GateRefusal | null> {
  const { store, uid, email, now } = input;
  const domain = emailDomain(email);
  const abuse = store.abuse;
  if (domain !== null && isDisposable(domain)) {
    await abuse?.flag({ uid, kind: "disposable-email", reason: "Asked to verify a throwaway inbox", domain, connection: null, evidence: { attempts: 1 }, now }).catch(() => {});
    return { status: 403, code: "disposable-email", message: DISPOSABLE_MESSAGE, retryAfter: 0 };
  }
  if (abuse === undefined) return null;
  const connection = connectionHash(connectionOf(input.ip), input.key);
  if (connection === null) return null;
  try {
    const settings = await readAbuseSettings(abuse);
    const hour = Math.floor(now / 3_600_000) * 3_600_000;
    const sends = await store.bumpRequestCount(`verify-send:${connection}`, hour);
    if (sends > settings.verifySendsPerHour) {
      return { status: 429, code: "verify-rate-limited", message: VERIFY_RATE_MESSAGE, retryAfter: Math.ceil((hour + 3_600_000 - now) / 1000) };
    }
    const accounts = await abuse.noteConnection(uid, connection, now);
    if (accounts > settings.newAccountsPerConnection) {
      await abuse.flag({ uid, kind: "verify-burst", reason: `${accounts} new accounts asked to verify from one connection in a day`, domain, connection, evidence: { accounts24h: accounts }, now }).catch(() => {});
      return { status: 429, code: "too-many-accounts", message: NEW_ACCOUNTS_MESSAGE, retryAfter: 86_400 };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Notes the connection an account uses free AI from, once per account and connection per isolate,
 * so the scan can see many accounts behind one network without a write on every request.
 */
export function createConnectionNoter(limit = 5000): (abuse: AbuseStore | undefined, uid: string, ip: string | null, key: string, now: number) => Promise<void> {
  const seen = new Set<string>();
  return async (abuse, uid, ip, key, now) => {
    if (abuse === undefined) return;
    const connection = connectionHash(connectionOf(ip), key);
    if (connection === null) return;
    const memo = `${uid}:${connection}`;
    if (seen.has(memo)) return;
    if (seen.size >= limit) seen.clear();
    seen.add(memo);
    await abuse.noteConnection(uid, connection, now).catch(() => { seen.delete(memo); });
  };
}

/* ── In memory: the same rules as the SQL, for tests and the local server ── */

interface MemoryUser { readonly uid: string; readonly status: string; readonly createdAt: number; readonly linkedAt?: number; readonly email?: string; readonly emailVerified?: boolean }

const DAY = 86_400_000;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const domainUnder = (domain: string | null, block: string): boolean => domain !== null && (domain === block || domain.endsWith(`.${block}`));

/**
 * The SQL's rules over a list of users: bans and blocks, the domain and connection bursts, and
 * automatic bans. The fast-start, earnings-review and card-traffic flags read tables this store
 * does not have; scripts/check-abuse-sql.mjs checks those against the real migration.
 */
export function createMemoryAbuseStore(users: () => Iterable<MemoryUser>, isAdmin: (email: string) => boolean = () => false): AbuseStore & { reset(): void } {
  let bans = new Map<string, { until: number | null; reason: string; source: BanSource; domain: string | null; bannedBy: string; bannedAt: number }>();
  let blocks = new Map<string, { until: number | null; reason: string; blockedBy: string; blockedAt: number }>();
  let connections = new Map<string, { uid: string; connection: string; firstAt: number; lastAt: number }>();
  let flags = new Map<string, { uid: string; kind: AbuseFlagKind; reason: string; domain: string | null; connection: string | null; evidence: Record<string, number>; firstAt: number; lastAt: number; status: "open" | "dismissed" }>();
  let actions: AbuseActionRow[] = [];
  let settings: AbuseSettings = DEFAULT_ABUSE_SETTINGS;

  const byUid = (uid: string): MemoryUser | undefined => [...users()].find((user) => user.uid === uid);
  const adminAccount = (uid: string): boolean => { const email = byUid(uid)?.email; return email !== undefined && isAdmin(email.toLowerCase()); };
  const emailOf = (uid: string | null): string | null => (uid === null ? null : byUid(uid)?.email ?? null);
  const act = (row: Omit<AbuseActionRow, "id" | "actorEmail" | "subjectEmail">): void => {
    actions.push({ ...row, id: actions.length + 1, actorEmail: emailOf(row.actor), subjectEmail: emailOf(row.subjectUid) });
  };
  const live = (until: number | null, now: number): boolean => until === null || until > now;
  const signedUpAt = (user: MemoryUser): number => Math.max(user.createdAt, user.linkedAt ?? 0);
  const putFlag = (uid: string, kind: AbuseFlagKind, reason: string, domain: string | null, connection: string | null, evidence: Record<string, number>, now: number): void => {
    if (byUid(uid) === undefined) return;
    const key = `${uid}:${kind}`;
    const old = flags.get(key);
    flags.set(key, { uid, kind, reason: reason.slice(0, REASON_MAX), domain: domain ?? old?.domain ?? null, connection: connection ?? old?.connection ?? null, evidence, firstAt: old?.firstAt ?? now, lastAt: Math.max(old?.lastAt ?? now, now), status: old?.status ?? "open" });
  };

  const store: AbuseStore & { reset(): void } = {
    reset() { bans = new Map(); blocks = new Map(); connections = new Map(); flags = new Map(); actions = []; settings = DEFAULT_ABUSE_SETTINGS; },
    async standing(uid, domain, now) {
      const ban = bans.get(uid);
      const block = [...blocks.entries()].filter(([name, entry]) => domainUnder(domain, name) && live(entry.until, now))
        .sort(([, a], [, b]) => (a.until === null ? -1 : b.until === null ? 1 : b.until - a.until))[0];
      return {
        ban: ban !== undefined && live(ban.until, now) ? { until: ban.until, reason: ban.reason, source: ban.source } : null,
        domain: block === undefined ? null : { domain: block[0], until: block[1].until, reason: block[1].reason },
      };
    },
    async noteConnection(uid, connection, now) {
      if (byUid(uid) !== undefined) {
        const key = `${uid}:${connection}`;
        const old = connections.get(key);
        connections.set(key, { uid, connection, firstAt: old?.firstAt ?? now, lastAt: Math.max(old?.lastAt ?? now, now) });
      }
      return [...connections.values()].filter((row) => row.connection === connection && row.firstAt > now - DAY).length;
    },
    async flag(input) { putFlag(input.uid, input.kind, input.reason, input.domain, input.connection, { ...input.evidence }, input.now); },
    async ban({ uids, until, reason, source, domain, actor, now }) {
      if (until !== null && until <= now) throw new Error("abuse_ban: until is in the past");
      let count = 0;
      for (const uid of new Set(uids)) {
        const user = byUid(uid);
        if (uid === actor || user === undefined || user.status === "deleted" || adminAccount(uid)) continue;
        if (source === "auto" && bans.has(uid)) continue;
        bans.set(uid, { until, reason: reason.slice(0, REASON_MAX), source, domain, bannedBy: actor, bannedAt: now });
        act({ at: now, actor, action: source === "auto" ? "auto-ban" : "ban", subjectUid: uid, subjectDomain: domain, reason, until, affected: 1 });
        count += 1;
      }
      return count;
    },
    async unban(uid, actor, now) {
      const found = bans.delete(uid);
      for (const flag of flags.values()) if (flag.uid === uid) flag.status = "dismissed";
      if (found) act({ at: now, actor, action: "unban", subjectUid: uid, subjectDomain: null, reason: null, until: null, affected: 0 });
      return found;
    },
    async blockDomain({ domain, until, reason, actor, now, banAccounts }) {
      const refused = domainRefusal(domain);
      if (refused !== null) throw refused;
      if ([...users()].some((user) => user.email !== undefined && isAdmin(user.email.toLowerCase()) && domainUnder(emailDomain(user.email), domain))) throw new DomainRefused("admin-domain");
      blocks.set(domain, { until, reason, blockedBy: actor, blockedAt: now });
      const banned = banAccounts
        ? await store.ban({ uids: [...users()].filter((user) => user.status !== "deleted" && domainUnder(emailDomain(user.email), domain)).map((user) => user.uid), until, reason, source: "domain", domain, actor, now })
        : 0;
      act({ at: now, actor, action: "block-domain", subjectUid: null, subjectDomain: domain, reason, until, affected: banned });
      return banned;
    },
    async unblockDomain({ domain, actor, now, liftBans }) {
      blocks.delete(domain);
      let lifted = 0;
      if (liftBans) for (const [uid, ban] of bans) if (ban.source === "domain" && ban.domain === domain) { bans.delete(uid); lifted += 1; }
      act({ at: now, actor, action: "unblock-domain", subjectUid: null, subjectDomain: domain, reason: null, until: null, affected: lifted });
      return lifted;
    },
    async dismiss(uid, actor, now) {
      let count = 0;
      for (const flag of flags.values()) if (flag.uid === uid && flag.status === "open") { flag.status = "dismissed"; count += 1; }
      if (count > 0) act({ at: now, actor, action: "dismiss", subjectUid: uid, subjectDomain: null, reason: null, until: null, affected: count });
      return count;
    },
    async settings() { return settings; },
    async putSettings(next, actor, now) {
      settings = { ...settings, ...next, updatedAt: now, updatedBy: actor };
      act({ at: now, actor, action: "settings", subjectUid: null, subjectDomain: null, reason: next.autoBan ? "Automatic bans on" : "Automatic bans off", until: null, affected: 0 });
    },
    async scan(now) {
      let expired = 0, domainsExpired = 0, flagged = 0, autoBanned = 0;
      for (const [uid, ban] of bans) if (ban.until !== null && ban.until <= now) { bans.delete(uid); expired += 1; act({ at: now, actor: "system", action: "expire", subjectUid: uid, subjectDomain: null, reason: null, until: ban.until, affected: 1 }); }
      for (const [domain, block] of blocks) if (block.until !== null && block.until <= now) { blocks.delete(domain); domainsExpired += 1; act({ at: now, actor: "system", action: "expire-domain", subjectUid: null, subjectDomain: domain, reason: null, until: block.until, affected: 0 }); }
      const recent = [...users()].filter((user) => user.email !== undefined && user.status !== "deleted" && signedUpAt(user) > now - 7 * DAY);
      const byDomain = new Map<string, MemoryUser[]>();
      for (const user of recent) {
        const domain = emailDomain(user.email);
        if (domain === null || isPublicMailbox(domain)) continue;
        byDomain.set(domain, [...(byDomain.get(domain) ?? []), user]);
      }
      for (const [domain, list] of byDomain) {
        const day1 = list.filter((user) => signedUpAt(user) > now - DAY).length;
        if (day1 < settings.domainSignups24h) continue;
        const evidence = { accounts24h: day1, accounts7d: list.length, verified7d: list.filter((user) => user.emailVerified === true).length };
        for (const user of list) if (!adminAccount(user.uid)) { putFlag(user.uid, "domain-burst", `${day1} accounts signed up on this email domain in a day`, domain, null, evidence, now); flagged += 1; }
      }
      const fresh = [...connections.values()].filter((row) => row.firstAt > now - DAY);
      const perConnection = new Map<string, number>();
      for (const row of fresh) perConnection.set(row.connection, (perConnection.get(row.connection) ?? 0) + 1);
      for (const row of fresh) {
        const count = perConnection.get(row.connection) ?? 0;
        if (count < settings.connectionAccounts24h || adminAccount(row.uid)) continue;
        putFlag(row.uid, "connection-burst", `${count} accounts first seen on one network connection in a day`, null, row.connection, { accounts24h: count }, now);
        flagged += 1;
      }
      if (settings.autoBan) {
        const unbanned = new Set(actions.filter((a) => a.action === "unban" && a.at > now - 30 * DAY).map((a) => a.subjectUid));
        const uids = [...new Set([...flags.values()].filter((f) => f.status === "open" && AUTO_BAN_KINDS.includes(f.kind) && f.lastAt > now - DAY && !bans.has(f.uid) && !unbanned.has(f.uid)).map((f) => f.uid))];
        if (uids.length > 0) autoBanned = await store.ban({ uids, until: now + settings.autoBanHours * 3_600_000, reason: "Automatic: many new accounts on one email domain or network", source: "auto", domain: null, actor: "system", now });
      }
      for (const [key, row] of connections) if (row.lastAt < now - 30 * DAY) connections.delete(key);
      const result = { expired, domainsExpired, flagged, autoBanned, at: now };
      settings = { ...settings, lastScanAt: now, lastScan: result };
      return result;
    },
    async overview(now) {
      const isBanned = (uid: string): boolean => { const ban = bans.get(uid); return ban !== undefined && live(ban.until, now); };
      // Accounts still waiting for a decision first, then the newest.
      const open = [...flags.values()].filter((flag) => flag.status === "open" && flag.lastAt > now - 7 * DAY)
        .sort((a, b) => Number(isBanned(a.uid)) - Number(isBanned(b.uid)) || b.lastAt - a.lastAt);
      const rows: AbuseFlagRow[] = open.map((flag) => {
        const user = byUid(flag.uid);
        return { ...flag, domain: flag.domain ?? emailDomain(user?.email), email: user?.email ?? null, signedUpAt: user === undefined ? null : signedUpAt(user), verified: user?.emailVerified === true, banned: isBanned(flag.uid) };
      });
      const group = <K extends string>(keyOf: (row: AbuseFlagRow) => K | null) => {
        const out = new Map<K, AbuseFlagRow[]>();
        for (const row of rows) { const key = keyOf(row); if (key !== null) out.set(key, [...(out.get(key) ?? []), row]); }
        return [...out.entries()].map(([key, list]) => {
          const accounts = new Set(list.map((row) => row.uid));
          return { key, list, accounts: accounts.size, banned: [...accounts].filter(isBanned).length, kinds: [...new Set(list.map((row) => row.kind))], lastAt: Math.max(...list.map((row) => row.lastAt)) };
        }).sort((a, b) => b.accounts - a.accounts);
      };
      const flagged = new Set(rows.map((row) => row.uid));
      return {
        settings,
        totals: { flaggedAccounts: flagged.size, unsuspended: [...flagged].filter((uid) => !isBanned(uid)).length },
        flags: rows.slice(0, 1000),
        byDomain: group((row) => row.domain).map(({ key, list: _list, ...rest }) => ({ ...rest, domain: key, blocked: [...blocks.entries()].some(([name, entry]) => domainUnder(key, name) && live(entry.until, now)), publicMailbox: isPublicMailbox(key) })),
        byConnection: group((row) => row.connection).map(({ key, list, ...rest }) => ({ ...rest, connection: key, domains: new Set(list.map((row) => row.domain)).size })),
        bans: [...bans.entries()].filter(([, ban]) => live(ban.until, now)).map(([uid, ban]) => ({ uid, email: emailOf(uid), ...ban, bannedByEmail: emailOf(ban.bannedBy) })).sort((a, b) => b.bannedAt - a.bannedAt),
        domains: [...blocks.entries()].filter(([, block]) => live(block.until, now)).map(([domain, block]) => ({ domain, ...block, blockedByEmail: emailOf(block.blockedBy), accounts: [...users()].filter((user) => domainUnder(emailDomain(user.email), domain)).length })),
        actions: [...actions].reverse().slice(0, 200),
        countedAt: now,
      };
    },
  };
  return store;
}
