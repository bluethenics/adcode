import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ABUSE_ACTIONS, ABUSE_FLAG_KINDS, CLEAR_STANDING, DEFAULT_ABUSE_SETTINGS, DomainRefused,
  type AbuseActionKind, type AbuseFlagKind, type AbuseOverview, type AbuseSettings, type AbuseStore, type AccountStanding,
  type BanSource, type ScanResult,
} from "../src/abuse.ts";

/**
 * The abuse guard in Postgres: the tables and functions of migration 20261207120000.
 *
 * Every write is one function call, so a ban, its audit row and the flags it dismisses land
 * together. `standing` is the one read on the request path; before the migration it fails and
 * readStanding (abuse.ts) answers "clear", so the API can ship first.
 */
const check = (error: { message: string } | null, what: string): void => { if (error !== null) throw new Error(`Abuse guard (${what}): ${error.message}`); };

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const num = (value: unknown): number => Number(value ?? 0);
const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const kinds = (value: unknown): AbuseFlagKind[] => (Array.isArray(value) ? value.filter((kind): kind is AbuseFlagKind => (ABUSE_FLAG_KINDS as readonly string[]).includes(kind)) : []);
const SOURCES: readonly BanSource[] = ["admin", "domain", "auto"];
const source = (value: unknown): BanSource => (SOURCES.includes(value as BanSource) ? (value as BanSource) : "admin");
const counts = (value: unknown): Record<string, number> => {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === "number" || (typeof v === "string" && /^\d+$/.test(v))).map(([k, v]) => [k, Number(v)]));
};
const scanResult = (value: unknown): ScanResult | null => (isRecord(value) ? { expired: num(value["expired"]), domainsExpired: num(value["domainsExpired"]), flagged: num(value["flagged"]), autoBanned: num(value["autoBanned"]), at: num(value["at"]) } : null);

export function settingsFromRow(row: unknown): AbuseSettings {
  if (!isRecord(row)) return DEFAULT_ABUSE_SETTINGS;
  const d = DEFAULT_ABUSE_SETTINGS;
  const int = (key: string, fallback: number): number => { const value = Number(row[key]); return Number.isInteger(value) ? value : fallback; };
  return {
    autoBan: row["auto_ban"] === true,
    autoBanHours: int("auto_ban_hours", d.autoBanHours),
    domainSignups24h: int("domain_signups_24h", d.domainSignups24h),
    connectionAccounts24h: int("connection_accounts_24h", d.connectionAccounts24h),
    fastStartMinutes: int("fast_start_minutes", d.fastStartMinutes),
    verifySendsPerHour: int("verify_sends_per_hour", d.verifySendsPerHour),
    newAccountsPerConnection: int("new_accounts_per_connection", d.newAccountsPerConnection),
    updatedAt: numOrNull(row["updated_at"]),
    updatedBy: str(row["updated_by"]),
    lastScanAt: numOrNull(row["last_scan_at"]),
    lastScan: scanResult(row["last_scan"]),
  };
}

export function standingFromJson(value: unknown): AccountStanding {
  if (!isRecord(value)) return CLEAR_STANDING;
  const ban = isRecord(value["ban"]) ? value["ban"] : null;
  const domain = isRecord(value["domain"]) ? value["domain"] : null;
  return {
    ban: ban === null ? null : { until: numOrNull(ban["until"]), reason: str(ban["reason"]) ?? "", source: source(ban["source"]) },
    domain: domain === null ? null : { domain: str(domain["domain"]) ?? "", until: numOrNull(domain["until"]), reason: str(domain["reason"]) ?? "" },
  };
}

export function overviewFromJson(value: unknown, now: number): AbuseOverview {
  const o = isRecord(value) ? value : {};
  const list = (key: string): Json[] => (Array.isArray(o[key]) ? (o[key] as unknown[]).filter(isRecord) : []);
  const flags = list("flags").flatMap((f) => {
      const [kind] = kinds([f["kind"]]);
      if (kind === undefined) return [];
      return [{
        uid: String(f["uid"]), kind, reason: str(f["reason"]) ?? "", domain: str(f["domain"]), connection: str(f["connection"]),
        evidence: counts(f["evidence"]), firstAt: num(f["firstAt"]), lastAt: num(f["lastAt"]), email: str(f["email"]),
        signedUpAt: numOrNull(f["signedUpAt"]), verified: f["verified"] === true, banned: f["banned"] === true,
      }];
  });
  // A database from before 20261207130000 sends no totals: count the listed flags instead.
  const totals = isRecord(o["totals"]) ? o["totals"] : null;
  const listed = new Set(flags.map((flag) => flag.uid));
  return {
    settings: settingsFromRow(o["settings"]),
    totals: totals !== null
      ? { flaggedAccounts: num(totals["flaggedAccounts"]), unsuspended: num(totals["unsuspended"]) }
      : { flaggedAccounts: listed.size, unsuspended: [...listed].filter((uid) => !flags.some((flag) => flag.uid === uid && flag.banned)).length },
    flags,
    byDomain: list("byDomain").map((g) => ({
      domain: String(g["domain"]), accounts: num(g["accounts"]), banned: num(g["banned"]), kinds: kinds(g["kinds"]), lastAt: num(g["lastAt"]),
      blocked: g["blocked"] === true, publicMailbox: g["publicMailbox"] === true,
    })),
    byConnection: list("byConnection").map((g) => ({
      connection: String(g["connection"]), accounts: num(g["accounts"]), banned: num(g["banned"]), domains: num(g["domains"]), kinds: kinds(g["kinds"]), lastAt: num(g["lastAt"]),
    })),
    bans: list("bans").map((b) => ({
      uid: String(b["uid"]), email: str(b["email"]), until: numOrNull(b["until"]), reason: str(b["reason"]) ?? "", source: source(b["source"]),
      domain: str(b["domain"]), bannedBy: String(b["bannedBy"] ?? ""), bannedByEmail: str(b["bannedByEmail"]), bannedAt: num(b["bannedAt"]),
    })),
    domains: list("domains").map((d) => ({
      domain: String(d["domain"]), until: numOrNull(d["until"]), reason: str(d["reason"]) ?? "", blockedBy: String(d["blockedBy"] ?? ""),
      blockedByEmail: str(d["blockedByEmail"]), blockedAt: num(d["blockedAt"]), accounts: num(d["accounts"]),
    })),
    actions: list("actions").flatMap((a) => {
      const action = a["action"];
      if (!(ABUSE_ACTIONS as readonly unknown[]).includes(action)) return [];
      return [{
        id: num(a["id"]), at: num(a["at"]), actor: String(a["actor"] ?? ""), actorEmail: str(a["actorEmail"]), action: action as AbuseActionKind,
        subjectUid: str(a["subjectUid"]), subjectEmail: str(a["subjectEmail"]), subjectDomain: str(a["subjectDomain"]), reason: str(a["reason"]),
        until: numOrNull(a["until"]), affected: num(a["affected"]),
      }];
    }),
    countedAt: numOrNull(o["countedAt"]) ?? now,
  };
}

export function createAbuseStore(lazy: () => Promise<SupabaseClient>): AbuseStore {
  const rpc = async <T>(name: string, args: Record<string, unknown>): Promise<T> => {
    const { data, error } = await (await lazy()).rpc(name, args);
    check(error, name);
    return data as T;
  };
  return {
    async standing(uid, domain, now) {
      return standingFromJson(await rpc<unknown>("account_standing", { p_uid: uid, p_domain: domain, p_now: now }));
    },
    async noteConnection(uid, connection, now) {
      return Number(await rpc<number>("abuse_note_connection", { p_uid: uid, p_connection: connection, p_now: now }));
    },
    async flag(input) {
      await rpc("abuse_flag", { p_uid: input.uid, p_kind: input.kind, p_reason: input.reason, p_domain: input.domain, p_connection: input.connection, p_evidence: input.evidence, p_now: input.now });
    },
    async ban({ uids, until, reason, source: from, domain, actor, now }) {
      return Number(await rpc<number>("abuse_ban", { p_uids: uids, p_until: until, p_reason: reason, p_source: from, p_domain: domain, p_actor: actor, p_now: now }));
    },
    async unban(uid, actor, now) {
      return (await rpc<boolean>("abuse_unban", { p_uid: uid, p_actor: actor, p_now: now })) === true;
    },
    async blockDomain({ domain, until, reason, actor, now, banAccounts }) {
      const { data, error } = await (await lazy()).rpc("abuse_block_domain", { p_domain: domain, p_until: until, p_reason: reason, p_actor: actor, p_now: now, p_ban_accounts: banAccounts });
      if (error !== null && /public-domain/.test(error.message)) throw new DomainRefused("public-domain");
      if (error !== null && /admin-domain/.test(error.message)) throw new DomainRefused("admin-domain");
      check(error, "abuse_block_domain");
      return Number(data);
    },
    async unblockDomain({ domain, actor, now, liftBans }) {
      return Number(await rpc<number>("abuse_unblock_domain", { p_domain: domain, p_actor: actor, p_now: now, p_lift_bans: liftBans }));
    },
    async dismiss(uid, actor, now) {
      return Number(await rpc<number>("abuse_dismiss", { p_uid: uid, p_actor: actor, p_now: now }));
    },
    async settings() {
      const { data, error } = await (await lazy()).from("abuse_settings").select("*").eq("id", 1).maybeSingle();
      check(error, "settings");
      return settingsFromRow(data);
    },
    async putSettings(next, actor, now) {
      await rpc("abuse_put_settings", { p_settings: next, p_actor: actor, p_now: now });
    },
    async scan(now) {
      return scanResult(await rpc<unknown>("abuse_scan", { p_now: now })) ?? { expired: 0, domainsExpired: 0, flagged: 0, autoBanned: 0, at: now };
    },
    async overview(now) {
      return overviewFromJson(await rpc<unknown>("abuse_overview", { p_now: now }), now);
    },
  };
}
