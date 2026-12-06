// Runs migration 20261206170000 (conversion insights) in a real Postgres (PGlite) and checks it.
//
// The route tests run on fakes; this is the check of the SQL that ships. It proves:
//   * read_website_conversion gives exactly what conversionFromEvents (the TypeScript spec in
//     services/api/src/websiteConversion.ts) gives over 400 generated visits - totals, every
//     breakdown and the buttons;
//   * read_activation_summary counts only installs that send activation events, and its funnel,
//     time-to-step, own models, agent runs, feature adoption with a week-later return, and the
//     furthest step with its friction are the figures worked out by hand for five accounts.
//
//   node scripts/check-conversion-sql.mjs [repo]
// (@electric-sql/pglite must be installed: npm install --no-save @electric-sql/pglite)
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const repo = process.argv[2] ?? fileURLToPath(new URL("..", import.meta.url)).replace(/[\\/]$/, "");
const mig = (name) => readFileSync(`${repo}/supabase/migrations/${name}`, "utf8");
const { conversionFromEvents } = await import(pathToFileURL(`${repo}/services/api/src/websiteConversion.ts`).href);

const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema cron;
  create table cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
  create function cron.schedule(n text, s text, c text) returns bigint language sql as 'insert into cron.job (jobname, schedule, command) values (n, s, c) returning jobid';
  create function cron.unschedule(id bigint) returns boolean language sql as 'delete from cron.job where jobid = id returning true';
  create table public.request_counts (uid text, window_start bigint, count int);
`);
await db.exec(mig("20260913090000_website_analytics.sql"));
// Only the placement column from the catalogue migration (the rest needs tables this check does not build).
await db.exec("alter table public.website_events add column if not exists placement text not null default ''");
await db.exec(mig("20261007011751_website_event_times.sql"));
await db.exec(mig("20261120120000_retention_tracking.sql"));
await db.exec(mig("20261206170000_conversion_insights.sql"));

// ── Website ────────────────────────────────────────────────────────────────────────────
const NOW = Date.parse("2026-12-06T15:00:00Z"), DAY = 86_400_000;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const sessions = {};
const sid = (s) => (sessions[s] ??= uuid());
const BASE = { path: "/", source: "direct", campaign: "", device: "desktop", value: 0, placement: "", country: "" };
const ev = (s, name, at, extra = {}) => ({ ...BASE, id: uuid(), session: sid(s), name, occurredAt: at, receivedAt: at + 500, ...extra });
const events = [];
// A reproducible crowd: 400 visits over 10 days with mixed steps.
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (list) => list[Math.floor(rand() * list.length)];
for (let i = 0; i < 400; i += 1) {
  const s = `v${i}`, t = NOW - Math.floor(rand() * 10 * DAY);
  const extra = { source: pick(["direct", "t.co", "x.com", "google", "news.ycombinator.com"]), country: pick(["", "DE", "US", "IN"]), device: pick(["desktop", "mobile"]) };
  if (rand() < 0.1) events.push(ev(s, "download_click", t - 1000, { placement: "sticky", ...extra }));
  events.push(ev(s, "page_view", t, { path: pick(["/", "/advertisers", "/versions", "/docs/x"]), ...extra }));
  if (rand() < 0.3) events.push(ev(s, "page_view", t + 2000, { path: "/pricing", ...extra, country: "FR" }));
  const r = rand();
  if (r < 0.2) events.push(ev(s, "web_app_open", t + 3000, { placement: pick(["hero", "closing", "hero-desktop-first"]), ...extra }));
  else if (r < 0.35) events.push(ev(s, "desktop_app_click", t + 3000, { placement: "hero", ...extra }));
  else if (r < 0.5) events.push(ev(s, "advertise_click", t + 3000, { placement: "hero", ...extra }));
  else if (r < 0.55) events.push(ev(s, "page_view", t + 3000, { path: "/portal", ...extra }));
  if (rand() < 0.3) events.push(ev(s, pick(["sign_up", "advertiser_created"]), t + 4000, extra));
  if (rand() < 0.2) events.push(ev(s, "campaign_created", t + 5000, extra));
}
await db.query("insert into public.website_events (id, session, name, path, source, campaign, device, value, placement, country, received_at, occurred_at) select * from jsonb_to_recordset($1::jsonb) as x(id uuid, session uuid, name text, path text, source text, campaign text, device text, value float8, placement text, country text, received_at bigint, occurred_at bigint)",
  [JSON.stringify(events.map((e) => ({ id: e.id, session: e.session, name: e.name, path: e.path, source: e.source, campaign: e.campaign, device: e.device, value: e.value, placement: e.placement, country: e.country || null, received_at: e.receivedAt, occurred_at: e.occurredAt })))]);
const start = NOW - 8 * DAY, end = NOW + 1;
const sql = (await db.query("select public.read_website_conversion($1, $2) as data", [start, end])).rows[0].data;
const spec = conversionFromEvents(events, start, end);
const norm = (rows) => [...(rows ?? [])].map((r) => ({ ...r, landed: Number(r.landed), cta: Number(r.cta), browser: Number(r.browser), desktop: Number(r.desktop), advertise: Number(r.advertise), account: Number(r.account), campaign: Number(r.campaign) })).sort((a, b) => (a.label < b.label ? -1 : 1));
assert.deepEqual(Object.fromEntries(Object.entries(sql.totals).map(([k, v]) => [k, Number(v)])), spec.totals);
for (const k of ["landing", "channel", "country", "device", "day"]) assert.deepEqual(norm(sql.breakdowns[k]), norm(spec.breakdowns[k]), k);
assert.deepEqual([...sql.buttons].map((b) => ({ label: b.label, sessions: Number(b.sessions) })).sort((a, b) => (a.label < b.label ? -1 : 1)), [...spec.buttons].sort((a, b) => (a.label < b.label ? -1 : 1)));
console.log("website conversion: SQL = spec", JSON.stringify(spec.totals));

// ── Activation ─────────────────────────────────────────────────────────────────────────
const people = {
  // New desktop install: everything, a key, Run in parallel, two features, still around 8 days later.
  ana: [["first_launch", NOW - 10 * DAY], ["platform", NOW - 10 * DAY, "desktop"], ["signed_in", NOW - 10 * DAY + 60_000, "google"], ["model_connected", NOW - 10 * DAY + 120_000, "key"],
        ["project_opened", NOW - 10 * DAY + 180_000], ["ai_message", NOW - 10 * DAY + 240_000], ["ai_turn_ok", NOW - 10 * DAY + 300_000], ["agent_run", NOW - 10 * DAY + 400_000, "parallel"],
        ["edit_applied", NOW - 10 * DAY + 500_000, "automatic"], ["feature_used", NOW - 10 * DAY + 600_000, "ai.exportchat"], ["feature_used", NOW - 10 * DAY + 700_000, "workbench.terminal"],
        ["day_active", NOW - 2 * DAY]],
  // New web install: one failed turn, then gone after the first day.
  ben: [["first_launch", NOW - 9 * DAY], ["platform", NOW - 9 * DAY, "web"], ["ai_message", NOW - 9 * DAY + 60_000], ["turn_failed", NOW - 9 * DAY + 70_000, "network"],
        ["connect_failed", NOW - 9 * DAY + 80_000, "key"], ["feature_used", NOW - 9 * DAY + 90_000, "workbench.terminal"]],
  // New install on an old version (no platform): not counted anywhere.
  cal: [["first_launch", NOW - 5 * DAY], ["ai_message", NOW - 5 * DAY + 1000]],
  // Old install, updated: active, counts for features, not in the cohort.
  dee: [["first_launch", NOW - 200 * DAY], ["platform", NOW - DAY, "desktop"], ["feature_used", NOW - DAY, "ai.exportchat"], ["agent_run", NOW - DAY, "cli.claude"]],
  // New install yesterday, opened a project only.
  eve: [["first_launch", NOW - DAY], ["platform", NOW - DAY, "desktop"], ["project_opened", NOW - DAY + 30_000]],
};
for (const [uid, list] of Object.entries(people)) {
  await db.query("select public.record_retention_events($1, $2, $3::jsonb)", [uid, NOW - 3_600_000, JSON.stringify(list.map(([name, at, code]) => ({ name, at, ...(code ? { code } : {}) })))]);
}
await db.query("select public.refresh_retention($1)", [NOW]);
const act = (await db.query("select public.read_activation_summary($1, 30) as data", [NOW])).rows[0].data;
const num = (o) => JSON.parse(JSON.stringify(o), (_k, v) => (typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v));
const a = num(act);
assert.equal(a.installs, 3); // ana, ben, eve
assert.equal(a.activeUsers, 4); // ana, ben, dee, eve: seen in 30 days with platform
assert.deepEqual(a.platforms, [{ code: "desktop", users: 2 }, { code: "web", users: 1 }]);
assert.deepEqual(a.funnel.map((s) => [s.step, s.users]), [["first_launch", 3], ["signed_in", 1], ["project_opened", 2], ["ai_message", 2], ["ai_turn_ok", 1], ["edit_applied", 1], ["returned_day1", 1], ["returned_day7", 1]]);
const tt = Object.fromEntries(a.timeTo.map((s) => [s.step, s]));
assert.deepEqual([tt.ai_turn_ok.users, tt.ai_turn_ok.medianMs], [1, 300_000]);
assert.deepEqual([tt.project_opened.users, tt.project_opened.medianMs, tt.project_opened.p75Ms], [2, 30_000, 180_000]);
assert.deepEqual([tt.preview_opened.users, tt.preview_opened.medianMs], [0, null]);
assert.deepEqual(a.connected, { users: 1, byCode: [{ code: "key", users: 1 }], failed: [{ code: "key", users: 1 }] });
assert.deepEqual(a.agents, [{ code: "parallel", users: 1 }]); // dee is not a new install
const f = Object.fromEntries(a.features.map((x) => [x.feature, x]));
assert.equal(f["workbench.terminal"].users, 2);
assert.equal(f["ai.exportchat"].users, 2);
// A week on: ana (retained) and ben (gone) are old enough; eve is not.
assert.deepEqual(f["workbench.terminal"].adopters, { eligible: 2, retained: 1 });
assert.deepEqual(f["ai.exportchat"].adopters, { eligible: 1, retained: 1 });
assert.deepEqual(f["ai.exportchat"].others, { eligible: 1, retained: 0 });
const st = Object.fromEntries(a.stuck.map((x) => [x.step, x]));
assert.equal(st.ai_message.users, 1);
assert.equal(st.ai_message.silent, 1);
assert.deepEqual(st.ai_message.friction.map((x) => x.key).sort(), ["connect_failed:key", "turn_failed:network"]);
assert.deepEqual([st.project_opened.users, st.project_opened.silent], [1, 0]);
console.log("activation: as expected", JSON.stringify({ installs: a.installs, funnel: a.funnel.map((s) => s.users) }));

console.log("ok");
await db.close();
