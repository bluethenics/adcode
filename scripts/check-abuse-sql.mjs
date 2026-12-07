// Runs migration 20261207120000 (abuse guard) in a real Postgres (PGlite) and checks it.
//
// The route tests run on the in-memory store; this is the check of the SQL that ships. It proves:
//   * the scan flags a sign-up burst on one custom domain, and never on a public mailbox or below
//     the threshold; a burst on one network connection; free AI used minutes after sign-up;
//   * automatic bans happen only when switched on, skip administrators, and never come back after
//     an administrator lifted one;
//   * a ban stops applying the moment `until` passes (read time), and the scan tidies it into the
//     audit log; the same for a domain block;
//   * a domain block covers subdomains, bans the accounts already there, refuses public mailbox
//     providers and an administrator's domain, and unblocking can lift what it placed;
//   * a deleted account keeps no connection, flag or ban;
//   * every table has RLS on and forced, nothing is granted to anon or authenticated, and every
//     function is service_role only with `search_path = ''`.
//
//   node scripts/check-abuse-sql.mjs [repo]
// (@electric-sql/pglite must be installed: npm install --no-save @electric-sql/pglite)
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const repo = process.argv[2] ?? fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");
const mig = (name) => readFileSync(`${repo}/supabase/migrations/${name}`, "utf8");

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema cron;
  create table cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
  create function cron.schedule(n text, s text, c text) returns bigint language sql as 'insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid';
  create function cron.unschedule(id bigint) returns boolean language sql as 'delete from cron.job where jobid = id returning true';
`);
// The real users table and its status check (init, identity, the deletion tombstone), admins,
// and email_domain() from the earnings review.
await db.exec(`
  create table public.users (uid text primary key, status text not null default 'active' check (status in ('active', 'banned')), created_at bigint not null, linked_at bigint);
  create table public.admins (email text primary key check (email = lower(email)), added_by text not null, added_at bigint not null);
`);
await db.exec(mig("20260825090000_user_identity.sql"));
await db.exec("alter table public.users add column if not exists email_verified boolean not null default false");
const deletion = mig("20261129120000_account_deletion.sql");
await db.exec(deletion.slice(0, deletion.indexOf("create or replace function")));
const review = mig("20261124120000_earning_reviews.sql");
await db.exec(review.replace(/^begin;|commit;\s*$/gm, ""));
// The far-off tables the scan reads, with only the columns it reads.
await db.exec(`
  create table public.ai_model_requests (id uuid primary key default gen_random_uuid(), uid text not null, started_at bigint not null, source text not null default 'chat');
  create table public.model_promo_claims (promo_id text not null, uid text not null, created_at bigint not null, primary key (promo_id, uid));
  create table public.ad_traffic_signals (id bigint generated always as identity primary key, uid text not null, signal text not null, enforced boolean not null, at bigint not null);
`);
await db.exec(mig("20261207120000_account_abuse.sql"));
assert.equal((await db.query("select count(*)::int as n from cron.job where jobname = 'abuse-scan'")).rows[0].n, 1, "scan scheduled once");
// Running it twice is harmless.
await db.exec(mig("20261207120000_account_abuse.sql"));
assert.equal((await db.query("select count(*)::int as n from cron.job where jobname = 'abuse-scan'")).rows[0].n, 1, "rerun keeps one schedule");
// The overview that counts every open flag (20261207130000), twice to show it reruns.
await db.exec(mig("20261207130000_abuse_overview_totals.sql"));
await db.exec(mig("20261207130000_abuse_overview_totals.sql"));

const NOW = Date.parse("2026-12-07T12:00:00Z"), HOUR = 3_600_000, DAY = 24 * HOUR;
const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const all = async (sql, params = []) => (await db.query(sql, params)).rows;
const user = (uid, email, createdAt, extra = {}) => db.query(
  "insert into public.users (uid, status, created_at, linked_at, email, email_verified) values ($1, $2, $3, $4, $5, $6)",
  [uid, extra.status ?? "active", createdAt, extra.linkedAt ?? null, email, extra.verified ?? true]);
const C1 = "a".repeat(32), C2 = "b".repeat(32);

// The farm: six accounts on one custom domain today, one more on a subdomain.
for (let i = 1; i <= 6; i += 1) await user(`farm${i}`, `f${i}@farm.example`, NOW - i * HOUR);
await user("farmsub", "x@sub.farm.example", NOW - 2 * HOUR);
// Six honest Gmail accounts today, and two on a small custom domain.
for (let i = 1; i <= 6; i += 1) await user(`gm${i}`, `g${i}@gmail.com`, NOW - i * HOUR);
await user("small1", "a@small.example", NOW - HOUR);
await user("small2", "b@small.example", NOW - HOUR);
// An anonymous account made a month ago and linked to the farm domain today counts as today.
await user("linked", "l@farm.example", NOW - 30 * DAY, { linkedAt: NOW - 3 * HOUR });
// An administrator on a company domain.
await user("boss", "boss@adminco.example", NOW - 90 * DAY);
await db.query("insert into public.admins (email, added_by, added_at) values ('boss@adminco.example', 'seed', 0)");

// Five accounts on one connection (and the administrator, never flagged).
for (const uid of ["gm1", "gm2", "gm3", "gm4", "gm5"]) await one("select public.abuse_note_connection($1, $2, $3) as n", [uid, C1, NOW - HOUR]);
assert.equal((await one("select public.abuse_note_connection($1, $2, $3) as n", ["boss", C1, NOW - HOUR])).n, 6, "counts the accounts first seen on a connection");
assert.equal((await one("select public.abuse_note_connection($1, $2, $3) as n", ["gm1", C2, NOW - HOUR])).n, 1);
assert.equal((await one("select public.abuse_note_connection($1, $2, $3) as n", ["nobody", C2, NOW - HOUR])).n, 1, "an unknown account is not noted");

// Free AI three minutes after sign-up (fast start) and an hour after (not).
await db.query("insert into public.ai_model_requests (uid, started_at) values ('small1', $1), ('small2', $2), ('small2', $3)", [NOW - HOUR + 3 * 60_000, NOW - HOUR + 60 * 60_000 - 1, NOW - HOUR + 61 * 60_000]);
// A promotion claimed two minutes after sign-up.
await db.query("insert into public.model_promo_claims values ('deepseek', 'gm6', $1)", [NOW - 6 * HOUR + 2 * 60_000]);

// ── The scan, automatic bans off (the default) ──────────────────────────────────────────
let scan = (await one("select public.abuse_scan($1) as r", [NOW])).r;
assert.equal(scan.autoBanned, 0, "no automatic bans while the switch is off");
const kinds = async (uid) => (await all("select kind from public.abuse_flags where uid = $1 order by kind", [uid])).map((r) => r.kind);
for (let i = 1; i <= 6; i += 1) assert.deepEqual(await kinds(`farm${i}`), ["domain-burst"], `farm${i}`);
assert.deepEqual(await kinds("linked"), ["domain-burst"], "linking today counts as signing up today");
assert.deepEqual(await kinds("farmsub"), [], "a subdomain alone is below the threshold");
const farm = await one("select evidence, reason, domain from public.abuse_flags where uid = 'farm1' and kind = 'domain-burst'");
assert.equal(farm.domain, "farm.example");
assert.equal(farm.evidence.accounts24h, 7);
assert.match(farm.reason, /^7 accounts signed up/);
assert.deepEqual(await kinds("gm6"), ["fast-start"], "a public mailbox never makes a domain burst; a promotion two minutes in is a fast start");
for (const uid of ["gm1", "gm2", "gm3", "gm4", "gm5"]) assert.ok((await kinds(uid)).includes("connection-burst"), uid);
assert.deepEqual(await kinds("boss"), [], "an administrator is never flagged");
assert.deepEqual(await kinds("small1"), ["fast-start"]);
assert.deepEqual(await kinds("small2"), [], "an hour later is not a fast start");
assert.equal((await one("select count(*)::int as n from public.account_bans")).n, 0);

// ── Automatic bans on ──────────────────────────────────────────────────────────────────
await db.query("select public.abuse_put_settings($1, 'boss', $2)", [JSON.stringify({ autoBan: true, autoBanHours: 72, domainSignups24h: 5, connectionAccounts24h: 5, fastStartMinutes: 10, verifySendsPerHour: 10, newAccountsPerConnection: 5 }), NOW]);
scan = (await one("select public.abuse_scan($1) as r", [NOW + 60_000])).r;
assert.equal(scan.autoBanned, 12, "seven farm accounts and five on the shared connection");
const ban = await one("select until, source, banned_by from public.account_bans where uid = 'farm1'");
assert.equal(Number(ban.until), NOW + 60_000 + 72 * HOUR);
assert.equal(ban.source, "auto");
assert.equal(ban.banned_by, "system");
assert.equal((await one("select count(*)::int as n from public.account_bans where uid in ('boss', 'small1', 'gm6')")).n, 0, "fast starts and administrators are not banned");
assert.equal((await one("select count(*)::int as n from public.abuse_actions where action = 'auto-ban'")).n, 12, "one audit row per account");

// The gate reads a ban until its end, and not a moment after.
const standing = async (uid, domain, at) => (await one("select public.account_standing($1, $2, $3) as s", [uid, domain, at])).s;
assert.equal(Number((await standing("farm1", "farm.example", NOW + 2 * HOUR)).ban.until), NOW + 60_000 + 72 * HOUR);
assert.equal((await standing("farm1", "farm.example", NOW + 60_000 + 72 * HOUR)).ban, null, "a ban ends at its until");
assert.equal((await standing("gm6", "gmail.com", NOW)).ban, null);

// Lifting a ban dismisses the account's flags, and the next automatic pass leaves it alone.
assert.equal((await one("select public.abuse_unban('farm2', 'boss', $1) as ok", [NOW + 2 * HOUR])).ok, true);
assert.equal((await one("select public.abuse_unban('farm2', 'boss', $1) as ok", [NOW + 2 * HOUR])).ok, false, "nothing to lift twice");
await db.query("delete from public.account_bans where uid = 'farm3'"); // as if it had expired
await db.query("update public.abuse_flags set status = 'open' where uid = 'farm2'"); // a new burst reopens nothing by itself
scan = (await one("select public.abuse_scan($1) as r", [NOW + 3 * HOUR])).r;
assert.equal((await one("select count(*)::int as n from public.account_bans where uid = 'farm2'")).n, 0, "an administrator's unban stands for 30 days");
assert.equal((await one("select count(*)::int as n from public.account_bans where uid = 'farm3'")).n, 1, "an account whose ban lapsed is banned again while it still bursts");

// Expiry tidies bans into the audit log.
scan = (await one("select public.abuse_scan($1) as r", [NOW + 80 * HOUR])).r;
assert.ok(scan.expired >= 10, `expired ${scan.expired}`);
assert.equal((await one("select count(*)::int as n from public.abuse_actions where action = 'expire' and actor = 'system'")).n, scan.expired);

// ── Administrator bans ─────────────────────────────────────────────────────────────────
await db.query("update public.abuse_settings set auto_ban = false");
assert.equal((await one("select public.abuse_ban(array['small2', 'boss', 'ghost'], null, 'Spam', 'admin', null, 'boss', $1) as n", [NOW])).n, 1, "skips administrators and unknown ids");
assert.equal((await one("select public.abuse_ban(array['small2'], $2, 'Shorter', 'admin', null, 'boss', $1) as n", [NOW, NOW + HOUR])).n, 1, "an administrator can change a ban");
assert.equal(Number((await one("select until from public.account_bans where uid = 'small2'")).until), NOW + HOUR);
assert.equal((await one("select public.abuse_ban(array['small2'], null, 'x', 'auto', null, 'system', $1) as n", [NOW])).n, 0, "an automatic ban never replaces one");
await assert.rejects(db.query("select public.abuse_ban(array['small2'], $2, 'x', 'admin', null, 'boss', $1)", [NOW, NOW - 1]), /past/);

// ── Domain blocks ──────────────────────────────────────────────────────────────────────
await user("late", "new@x.farm.example", NOW + 4 * HOUR);
const banned = (await one("select public.abuse_block_domain('Farm.Example', $2, 'Fake accounts', 'boss', $1, true) as n", [NOW + 5 * HOUR, NOW + 5 * HOUR + 7 * DAY])).n;
assert.equal(banned, 9, "every account on the domain and its subdomains");
assert.equal((await one("select count(*)::int as n from public.account_bans where source = 'domain' and domain = 'farm.example'")).n, 9);
const d = await standing("somebody-new", "deep.x.farm.example", NOW + 6 * HOUR);
assert.equal(d.domain.domain, "farm.example", "a subdomain is blocked with its domain");
assert.equal((await standing("somebody-new", "notfarm.example", NOW + 6 * HOUR)).domain, null, "a lookalike suffix is not a subdomain");
assert.equal((await standing("somebody-new", "farm.example", NOW + 5 * HOUR + 7 * DAY)).domain, null, "a block ends at its until");
await assert.rejects(db.query("select public.abuse_block_domain('gmail.com', null, 'x', 'boss', $1, true)", [NOW]), /public-domain/);
await assert.rejects(db.query("select public.abuse_block_domain('hotmail.co.uk', null, 'x', 'boss', $1, true)", [NOW]), /public-domain/);
await assert.rejects(db.query("select public.abuse_block_domain('adminco.example', null, 'x', 'boss', $1, true)", [NOW]), /admin-domain/);
await assert.rejects(db.query("select public.abuse_block_domain('not a domain', null, 'x', 'boss', $1, false)", [NOW]), /check/, "only a real domain");
await assert.rejects(db.query("select public.abuse_block_domain('example', null, 'x', 'boss', $1, false)", [NOW]), /admin-domain/, "a parent of an administrator's domain");
// The overview groups what it found.
const overview = (await one("select public.abuse_overview($1) as o", [NOW + 6 * HOUR])).o;
assert.equal(overview.domains.length, 1);
assert.equal(overview.domains[0].accounts, 9);
assert.equal(overview.bans.filter((b) => b.domain === "farm.example").length, 9);
assert.ok(overview.byDomain.some((g) => g.domain === "farm.example" && g.blocked === true));
assert.ok(overview.byConnection.some((g) => g.connection === C1 && g.accounts === 5));
assert.ok(overview.actions.some((a) => a.action === "block-domain" && a.subjectDomain === "farm.example" && a.affected === 9 && a.actorEmail === "boss@adminco.example"));
assert.equal(overview.settings.auto_ban, false);
assert.ok(overview.flags.every((f) => typeof f.reason === "string" && f.lastAt > 0));
// Totals count every open flag, and the accounts not suspended come first.
const truth = await one(`select count(distinct uid)::int as flagged, count(distinct uid) filter (where not exists (select 1 from public.account_bans b where b.uid = f.uid))::int as free
  from public.abuse_flags f where status = 'open' and last_at > $1`, [NOW + 6 * HOUR - 7 * DAY]);
assert.deepEqual(overview.totals, { flaggedAccounts: truth.flagged, unsuspended: truth.free });
const firstBanned = overview.flags.findIndex((f) => f.banned);
assert.ok(firstBanned === -1 || overview.flags.slice(firstBanned).every((f) => f.banned), "not suspended first");
assert.ok(truth.free > 0 && truth.flagged > truth.free, "the fixture has both kinds");
// Unblocking can lift the bans the block placed, and only those.
assert.equal((await one("select public.abuse_unblock_domain('farm.example', 'boss', $1, true) as n", [NOW + 7 * HOUR])).n, 9);
assert.equal((await one("select count(*)::int as n from public.account_bans")).n, 1, "the separate ban on small2 stays");
// A timed block is tidied by the scan.
await db.query("select public.abuse_block_domain('farm.example', $2, 'Again', 'boss', $1, false)", [NOW + 7 * HOUR, NOW + 8 * HOUR]);
scan = (await one("select public.abuse_scan($1) as r", [NOW + 9 * HOUR])).r;
assert.equal(scan.domainsExpired, 1);
assert.equal((await one("select count(*)::int as n from public.abuse_actions where action = 'expire-domain'")).n, 1);

// ── A deleted account keeps no trail ───────────────────────────────────────────────────
await db.query("select public.abuse_ban(array['gm1'], null, 'x', 'admin', null, 'boss', $1)", [NOW + 9 * HOUR]);
await db.query("update public.users set status = 'deleted', email = null where uid = 'gm1'");
for (const table of ["account_bans", "abuse_flags", "account_connections"]) {
  assert.equal((await one(`select count(*)::int as n from public.${table} where uid = 'gm1'`)).n, 0, table);
}
assert.equal((await one("select public.abuse_ban(array['gm1'], null, 'x', 'admin', null, 'boss', $1) as n", [NOW + 9 * HOUR])).n, 0, "a deleted account is not banned");

// ── Security ───────────────────────────────────────────────────────────────────────────
const TABLES = ["abuse_settings", "account_bans", "blocked_email_domains", "account_connections", "abuse_flags", "abuse_actions"];
for (const table of TABLES) {
  const rls = await one("select relrowsecurity, relforcerowsecurity from pg_class where oid = $1::regclass", [`public.${table}`]);
  assert.ok(rls.relrowsecurity && rls.relforcerowsecurity, `${table}: RLS on and forced`);
  for (const role of ["anon", "authenticated"]) {
    for (const privilege of ["select", "insert", "update", "delete"]) {
      assert.equal((await one("select has_table_privilege($1, $2, $3) as ok", [role, `public.${table}`, privilege])).ok, false, `${role} ${privilege} ${table}`);
    }
  }
  assert.equal((await one("select count(*)::int as n from pg_policies where tablename = $1", [table])).n, 0, `${table}: no policy`);
}
const functions = await all(`
  select p.oid::regprocedure::text as sig, p.prosecdef, p.proconfig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (p.proname like 'abuse_%' or p.proname = 'account_standing')`);
assert.ok(functions.length >= 14, `functions: ${functions.length}`);
for (const fn of functions) {
  assert.ok((fn.proconfig ?? []).includes("search_path=\"\"") || (fn.proconfig ?? []).includes("search_path=''"), `${fn.sig}: search_path ''`);
  for (const role of ["anon", "authenticated"]) {
    assert.equal((await one("select has_function_privilege($1, $2, 'execute') as ok", [role, fn.sig])).ok, false, `${role} may not run ${fn.sig}`);
  }
}

console.log(`abuse guard SQL: ${functions.length} functions, ${TABLES.length} tables checked; scan, bans, expiry, domain blocks and security as specified`);
