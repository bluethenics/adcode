// Runs migration 20261206190000 (the advertiser API) in a real Postgres (PGlite) and checks it.
//
// The route tests run on the in-memory store; this is the check of the SQL that ships. It proves:
//   * every new table has row level security forced, and anon and authenticated can neither read,
//     write nor call anything it adds;
//   * a click redirect records one click per serve, however often it is clicked;
//   * a conversion is recorded once: a retry is "deduped", the same event id on another click is a
//     "conflict", and nothing is counted twice;
//   * an advertiser can never report against another advertiser's click, and a test key's
//     conversion never lands on a live click (or the reverse): both read "unknown_click";
//   * the 30-day attribution window and the clock skew allowance hold at their edges;
//   * advertiser_delivery_by_card adds up, campaign by campaign and day by day, to exactly what
//     series_for_advertiser (the portal's chart) says, test cards excluded.
//
//   node scripts/check-advertiser-api-sql.mjs [repo]
// (@electric-sql/pglite must be resolvable: npm install --no-save @electric-sql/pglite, or run a
//  copy of this file from a folder whose node_modules has it, passing the repo path.)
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
  create table public.campaigns (campaign_id text primary key, advertiser_id text not null);
  create table public.serves (serve_id text primary key, campaign_id text, test boolean);
  create table public.receipts (receipt_id text primary key, uid text not null, creative_id text not null, campaign_id text not null,
    outcome text not null, credited_micros bigint not null, cost_micros bigint not null, created_at bigint not null);
`);
// The portal's chart query as it ships, to compare against.
await db.exec(mig("20260928131606_reports_exclude_test_cards.sql"));
await db.exec(mig("20261206190000_advertiser_api.sql"));
// Applying it twice is harmless (a re-run after a partial failure).
await db.exec(mig("20261206190000_advertiser_api.sql"));
assert.equal((await db.query("select count(*)::int as n from cron.job where jobname = 'advertiser-clicks-prune'")).rows[0].n, 1);

// ── Locked down ────────────────────────────────────────────────────────────────────────
const TABLES = ["advertiser_api_keys", "advertiser_clicks", "advertiser_conversions"];
for (const table of TABLES) {
  const row = (await db.query("select relrowsecurity, relforcerowsecurity from pg_class where oid = $1::regclass", [`public.${table}`])).rows[0];
  assert.deepEqual(row, { relrowsecurity: true, relforcerowsecurity: true }, `${table}: RLS forced`);
  for (const role of ["anon", "authenticated"]) {
    for (const privilege of ["select", "insert", "update", "delete"]) {
      const has = (await db.query("select has_table_privilege($1, $2, $3) as ok", [role, `public.${table}`, privilege])).rows[0].ok;
      assert.equal(has, false, `${role} has no ${privilege} on ${table}`);
    }
  }
  assert.equal((await db.query("select count(*)::int as n from pg_policies where tablename = $1", [table])).rows[0].n, 0, `${table}: no policy`);
}
const FUNCTIONS = [
  "record_advertiser_click(text, text, text, text, text, bigint)",
  "record_advertiser_conversion(text, boolean, text, text, text, text, bigint, bigint, bigint, text, bigint, bigint)",
  "touch_advertiser_api_key(text, bigint)",
  "advertiser_delivery_by_card(text, bigint, bigint)",
  "advertiser_conversion_counts(text, bigint, bigint)",
  "prune_advertiser_clicks()",
];
for (const fn of FUNCTIONS) {
  const meta = (await db.query("select prosecdef, proconfig from pg_proc where oid = $1::regprocedure", [`public.${fn}`])).rows[0];
  assert.equal(meta.prosecdef, true, `${fn}: security definer`);
  assert.deepEqual(meta.proconfig, ['search_path=""'], `${fn}: empty search path`);
  for (const role of ["anon", "authenticated"]) {
    const has = (await db.query("select has_function_privilege($1, $2, 'execute') as ok", [role, `public.${fn}`])).rows[0].ok;
    assert.equal(has, false, `${role} cannot call ${fn}`);
  }
  assert.equal((await db.query("select has_function_privilege('service_role', $1, 'execute') as ok", [`public.${fn}`])).rows[0].ok, true, `service_role calls ${fn}`);
}
// And for real: an anonymous role reading a key table is refused outright.
await db.exec("set role anon");
await assert.rejects(db.query("select * from public.advertiser_api_keys"), /permission denied/);
await assert.rejects(db.query("select public.record_advertiser_click('c1_' || repeat('a', 32), 's', 'adv', 'camp', 'cr', 1)"), /permission denied/);
await db.exec("reset role");
console.log("locked down: RLS forced on", TABLES.length, "tables, no anon or authenticated access,", FUNCTIONS.length, "definer functions with an empty search path");

// ── Keys ───────────────────────────────────────────────────────────────────────────────
const NOW = Date.parse("2026-12-06T15:00:00Z"), DAY = 86_400_000;
const hash = "a".repeat(64);
await db.query("insert into public.advertiser_api_keys (key_id, advertiser_id, owner_uid, name, display_prefix, token_hash, scopes, mode, created_at) values ('ak_' || repeat('0', 24), 'adv-a', 'uid-a', 'Server', 'adcadv_AbCd', $1, array['read','ingest'], 'live', $2)", [hash, NOW]);
await assert.rejects(db.query("insert into public.advertiser_api_keys (key_id, advertiser_id, owner_uid, name, display_prefix, token_hash, scopes, mode, created_at) values ('ak_' || repeat('1', 24), 'adv-a', 'uid-a', 'Bad', 'adcadv_AbCd', $1, array['admin'], 'live', $2)", ["b".repeat(64), NOW]), /check/, "an unknown scope is refused");
await assert.rejects(db.query("insert into public.advertiser_api_keys (key_id, advertiser_id, owner_uid, name, display_prefix, token_hash, scopes, mode, created_at) values ('ak_' || repeat('2', 24), 'adv-a', 'uid-a', 'Dup', 'adcadv_AbCd', $1, array['read'], 'live', $2)", [hash, NOW]), /unique|duplicate/, "a hash is unique");
await db.query("select public.touch_advertiser_api_key('ak_' || repeat('0', 24), $1)", [NOW]);
await db.query("select public.touch_advertiser_api_key('ak_' || repeat('0', 24), $1)", [NOW + 30_000]);
assert.equal(Number((await db.query("select last_used_at from public.advertiser_api_keys")).rows[0].last_used_at), NOW, "touched at most once a minute");
await db.query("select public.touch_advertiser_api_key('ak_' || repeat('0', 24), $1)", [NOW + 61_000]);
assert.equal(Number((await db.query("select last_used_at from public.advertiser_api_keys")).rows[0].last_used_at), NOW + 61_000);
console.log("keys: scopes checked, hashes unique, last used written at most once a minute");

// ── Clicks ─────────────────────────────────────────────────────────────────────────────
const cid = (prefix, n) => `${prefix}_${String(n).padStart(32, "x")}`;
const click = async (id, serve, adv, camp, at) => (await db.query("select public.record_advertiser_click($1, $2, $3, $4, 'cr-1', $5) as id", [id, serve, adv, camp, at])).rows[0].id;
assert.equal(await click(cid("c1", 1), "s-1", "adv-a", "camp-a", NOW), cid("c1", 1));
assert.equal(await click(cid("c1", 2), "s-1", "adv-a", "camp-a", NOW + 5000), cid("c1", 1), "a second click on one serve keeps the first id");
assert.equal(await click(cid("c1", 3), "s-2", "adv-b", "camp-b", NOW), cid("c1", 3));
assert.equal((await db.query("select count(*)::int as n from public.advertiser_clicks")).rows[0].n, 2);
await db.query("insert into public.advertiser_clicks (click_id, advertiser_id, test, clicked_at) values ($1, 'adv-a', true, $2)", [cid("tc1", 4), NOW]);
await assert.rejects(db.query("insert into public.advertiser_clicks (click_id, advertiser_id, test, clicked_at) values ($1, 'adv-a', false, $2)", [cid("tc1", 5), NOW]), /check/, "a test id is always a test click");
await assert.rejects(db.query("insert into public.advertiser_clicks (click_id, advertiser_id, test, clicked_at) values ($1, 'adv-a', true, $2)", [cid("c1", 6), NOW]), /check/, "a live id is never a test click");
console.log("clicks: one per serve, test and live ids kept apart");

// ── Conversions ────────────────────────────────────────────────────────────────────────
const WINDOW = 30 * DAY, SKEW = 5 * 60_000;
const convert = async ({ adv = "adv-a", test = false, clickId = cid("c1", 1), eventId = "ev-1", at = NOW + DAY, received = NOW + 2 * DAY, value = null } = {}) =>
  (await db.query("select * from public.record_advertiser_conversion($1, $2, 'ak_x', $3, $4, 'signup_completed', $5, $6, $7, $8, $9, $10)",
    [adv, test, clickId, eventId, at, received, value, value === null ? null : "USD", WINDOW, SKEW])).rows[0];
assert.deepEqual(await convert({ value: 4_990_000 }), { result: "recorded", campaign_id: "camp-a" });
assert.deepEqual(await convert(), { result: "deduped", campaign_id: "camp-a" }, "a retry is a success that adds nothing");
assert.deepEqual(await convert({ clickId: cid("c1", 3), adv: "adv-b" }), { result: "recorded", campaign_id: "camp-b" }, "event ids are per advertiser");
assert.deepEqual(await convert({ clickId: cid("c1", 3) }), { result: "unknown_click", campaign_id: null }, "another advertiser's click looks like no click");
assert.deepEqual(await convert({ test: true }), { result: "unknown_click", campaign_id: null }, "a test key cannot land on a live click");
assert.deepEqual(await convert({ clickId: cid("tc1", 4) }), { result: "unknown_click", campaign_id: null }, "a live key cannot land on a test click");
assert.deepEqual(await convert({ test: true, clickId: cid("tc1", 4), eventId: "ev-1" }), { result: "recorded", campaign_id: null }, "test events have their own ids");
await click(cid("c1", 7), "s-7", "adv-a", "camp-a", NOW);
assert.deepEqual(await convert({ clickId: cid("c1", 7) }), { result: "conflict", campaign_id: null }, "one event id, two clicks");
assert.deepEqual(await convert({ eventId: "late", at: NOW + WINDOW + 1, received: NOW + WINDOW + 2 }), { result: "outside_window", campaign_id: null });
assert.deepEqual(await convert({ eventId: "edge", at: NOW + WINDOW, received: NOW + WINDOW + 2 }), { result: "recorded", campaign_id: "camp-a" });
assert.deepEqual(await convert({ eventId: "early", at: NOW - SKEW - 1 }), { result: "outside_window", campaign_id: null });
assert.deepEqual(await convert({ eventId: "skewed", at: NOW - SKEW }), { result: "recorded", campaign_id: "camp-a" });
assert.deepEqual(await convert({ eventId: "future", at: NOW + DAY, received: NOW + DAY - SKEW - 1 }), { result: "outside_window", campaign_id: null }, "not in the future");
const stored = (await db.query("select count(*)::int as n, count(*) filter (where test)::int as t from public.advertiser_conversions")).rows[0];
assert.deepEqual(stored, { n: 5, t: 1 }, "five recorded, nothing twice");
const counts = (await db.query("select * from public.advertiser_conversion_counts('adv-a', $1, $2)", [NOW - DAY, NOW + 40 * DAY])).rows;
assert.equal(counts.reduce((n, row) => n + Number(row.conversions), 0), 3, "live conversions only, this advertiser only");
assert.equal(counts.reduce((n, row) => n + BigInt(row.value_micros), 0n), 4_990_000n);
console.log("conversions: recorded once, retries deduped, conflicts and other advertisers refused, window edges hold");

// ── Delivery by card = the portal's series ─────────────────────────────────────────────
await db.exec("insert into public.campaigns values ('camp-a', 'adv-a'), ('camp-a2', 'adv-a'), ('camp-b', 'adv-b')");
let seed = 11;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const rows = [];
for (let i = 0; i < 1500; i += 1) {
  const campaign = ["camp-a", "camp-a2", "camp-b"][Math.floor(rand() * 3)];
  const at = NOW - Math.floor(rand() * 12 * DAY);
  const outcome = rand() < 0.15 ? "click" : rand() < 0.1 ? "dismissed" : "impression";
  const cost = rand() < 0.1 ? 0 : 1 + Math.floor(rand() * 5000);
  rows.push({ receipt_id: `s-${i}:${outcome}`, uid: `u${i % 40}`, creative_id: `cr-${campaign}-${Math.floor(rand() * 3)}`, campaign_id: campaign, outcome, credited_micros: 0, cost_micros: cost, created_at: at });
}
await db.query("insert into public.receipts select * from jsonb_to_recordset($1::jsonb) as x(receipt_id text, uid text, creative_id text, campaign_id text, outcome text, credited_micros bigint, cost_micros bigint, created_at bigint)", [JSON.stringify(rows)]);
const since = NOW - 9 * DAY;
const series = (await db.query("select * from public.series_for_advertiser('adv-a', $1)", [since])).rows;
const byCard = (await db.query("select * from public.advertiser_delivery_by_card('adv-a', $1, $2)", [since, NOW + DAY])).rows;
assert.ok(byCard.length > series.length, "more than one card a day");
assert.ok(byCard.every((row) => row.campaign_id !== "camp-b"), "only this advertiser's cards");
const folded = new Map();
for (const row of byCard) {
  const key = `${row.day} ${row.campaign_id}`;
  const sum = folded.get(key) ?? { day: row.day, campaign_id: row.campaign_id, impressions: 0, clicks: 0, spent_micros: 0n };
  sum.impressions += Number(row.impressions); sum.clicks += Number(row.clicks); sum.spent_micros += BigInt(row.spent_micros);
  folded.set(key, sum);
}
const norm = (list) => list.map((r) => ({ day: r.day, campaign_id: r.campaign_id, impressions: Number(r.impressions), clicks: Number(r.clicks), spent_micros: String(r.spent_micros) }));
assert.deepEqual(norm([...folded.values()]), norm(series), "cards add up to the portal's series");
const upTo = (await db.query("select * from public.advertiser_delivery_by_card('adv-a', $1, $2)", [since, NOW - 3 * DAY])).rows;
assert.ok(upTo.every((row) => row.day < new Date(NOW - 3 * DAY).toISOString().slice(0, 10) || row.day === new Date(NOW - 3 * DAY).toISOString().slice(0, 10)), "until is respected");
console.log("delivery by card: adds up to series_for_advertiser over", series.length, "day-campaign rows");

// ── Pruning ────────────────────────────────────────────────────────────────────────────
await db.query("insert into public.advertiser_clicks (click_id, serve_id, advertiser_id, campaign_id, creative_id, test, clicked_at) values ($1, 's-old', 'adv-a', 'camp-a', 'cr-1', false, 0), ($2, null, 'adv-a', null, null, true, 0)", [cid("c1", 8), cid("tc1", 9)]);
await db.exec("select public.prune_advertiser_clicks()");
assert.equal((await db.query("select count(*)::int as n from public.advertiser_clicks where clicked_at = 0")).rows[0].n, 0, "old clicks without conversions go");
assert.equal((await db.query("select count(*)::int as n from public.advertiser_clicks where click_id = $1", [cid("c1", 1)])).rows[0].n, 1, "recent clicks stay");
console.log("pruning: clicks past 60 days without a conversion are removed");
console.log("advertiser API SQL: all checks passed");
