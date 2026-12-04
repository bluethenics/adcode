// Checks migration 20261204130000_growth_cache.sql in a real Postgres (PGlite).
//
// The three growth counts are stood in for by functions that record each call, so this proves
// the wrapping, not the counting (which is unchanged):
//   * before the first background count, each function counts on demand, as before;
//   * refresh_growth_cache() stores all three, counted at one moment, the baseline a day earlier;
//   * after it, the functions answer from the stored row, with `cachedAt`, and never count again;
//   * a count that fails keeps its last stored figures and does not stop the other two;
//   * the pg_cron job is scheduled once, and running the migration again changes nothing.
//
//   node scripts/check-growth-cache-sql.mjs
// (@electric-sql/pglite must be installed: npm install --no-save @electric-sql/pglite, or set
// PGLITE to the path of its dist/index.js)
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const { PGlite } = await import(process.env.PGLITE ? pathToFileURL(process.env.PGLITE).href : "@electric-sql/pglite");
const db = new PGlite();
await db.exec(`
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema cron;
  create table cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
  create function cron.schedule(p_name text, p_schedule text, p_command text) returns bigint language sql as
    $$ insert into cron.job (jobname, schedule, command) values (p_name, p_schedule, p_command) returning jobid $$;
  create function cron.unschedule(p_id bigint) returns boolean language sql as $$ delete from cron.job where jobid = p_id returning true $$;

  create table public.calls (name text, at bigint);
  create table public.fail (name text primary key);
  create function public.growth_stats(p_now bigint) returns jsonb language plpgsql security definer as $$
  begin
    if exists (select 1 from public.fail where name = 'growth_stats') then raise exception 'statement timeout'; end if;
    insert into public.calls values ('growth_stats', p_now);
    return jsonb_build_object('developers', 10, 'countedFor', p_now);
  end $$;
  create function public.developer_counts(p_now bigint) returns jsonb language plpgsql security definer as $$
  begin
    insert into public.calls values ('developer_counts', p_now);
    return jsonb_build_object('developers', 10, 'developersThisWeek', 2);
  end $$;
  create function public.read_growth_day_baseline(p_at bigint) returns jsonb language plpgsql security invoker as $$
  begin
    insert into public.calls values ('read_growth_day_baseline', p_at);
    return jsonb_build_object('developers', 9, 'countedFor', p_at);
  end $$;
  -- As the earlier migrations left them.
  revoke all on function public.growth_stats(bigint), public.developer_counts(bigint), public.read_growth_day_baseline(bigint) from public, anon, authenticated;
  grant execute on function public.growth_stats(bigint), public.developer_counts(bigint), public.read_growth_day_baseline(bigint) to service_role;
`);

const migration = readFileSync(new URL("../supabase/migrations/20261204130000_growth_cache.sql", import.meta.url), "utf8");
await db.exec(migration);

const one = async (sql, params = []) => (await db.query(sql, params)).rows[0];
const calls = async (name) => Number((await one("select count(*)::int as n from public.calls where name = $1", [name])).n);

// 1. Nothing stored yet: counted on demand, exactly as before.
const live = (await one("select public.growth_stats(123) as v")).v;
assert.deepEqual(live, { developers: 10, countedFor: 123 });
assert.equal(await calls("growth_stats"), 1);
assert.equal((await one("select public.developer_counts(5) as v")).v.developersThisWeek, 2);
assert.equal((await one("select public.read_growth_day_baseline(7) as v")).v.countedFor, 7);

// 2. The background count stores all three at one moment, the baseline a day before it.
const report = (await one("select public.refresh_growth_cache() as r")).r;
assert.deepEqual(Object.keys(report).sort(), ["developer_counts", "growth_day_baseline", "growth_stats"]);
for (const value of Object.values(report)) assert.equal(typeof value, "number", `refresh failed: ${JSON.stringify(report)}`);
const rows = (await db.query("select name, as_of from public.growth_cache order by name")).rows;
assert.equal(rows.length, 3);
const at = Object.fromEntries(rows.map((row) => [row.name, Number(row.as_of)]));
assert.equal(at.growth_stats, at.developer_counts);
assert.equal(at.growth_stats - at.growth_day_baseline, 86_400_000);
assert.ok(Math.abs(at.growth_stats - Date.now()) < 60_000, "counted now");

// 3. From now on the functions answer from the stored rows and never count again.
const before = await calls("growth_stats");
const cached = (await one("select public.growth_stats(999) as v")).v;
assert.equal(cached.countedFor, at.growth_stats);
assert.equal(Number(cached.cachedAt), at.growth_stats);
assert.equal(await calls("growth_stats"), before);
const counter = (await one("select public.developer_counts(1) as v")).v;
assert.equal(Number(counter.cachedAt), at.developer_counts);
const baseline = (await one("select public.read_growth_day_baseline(1) as v")).v;
assert.equal(baseline.countedFor, at.growth_day_baseline);
assert.equal(Number(baseline.cachedAt), at.growth_day_baseline);

// 4. A count that fails keeps its old figures; the others still land.
await db.exec("insert into public.fail values ('growth_stats')");
await new Promise((resolve) => setTimeout(resolve, 20));
const partial = (await one("select public.refresh_growth_cache() as r")).r;
assert.match(String(partial.growth_stats), /statement timeout/);
assert.equal(typeof partial.developer_counts, "number");
const after = Object.fromEntries((await db.query("select name, as_of from public.growth_cache")).rows.map((row) => [row.name, Number(row.as_of)]));
assert.equal(after.growth_stats, at.growth_stats, "failed count keeps its last figures");
assert.ok(after.developer_counts > at.developer_counts, "the others moved on");

// 5. Scheduled once; the migration can run again without renaming the renamed.
await db.exec(migration);
const jobs = (await db.query("select schedule, command from cron.job where jobname = 'growth-cache'")).rows;
assert.equal(jobs.length, 1);
assert.equal(jobs[0].schedule, "*/10 * * * *");
assert.match(jobs[0].command, /statement_timeout = '10min'.*refresh_growth_cache/);
assert.equal(Number((await one("select public.growth_stats(1) as v")).v.cachedAt), at.growth_stats);

// 6. Only the service role may call any of it.
for (const fn of ["growth_stats(bigint)", "developer_counts(bigint)", "read_growth_day_baseline(bigint)", "refresh_growth_cache()", "growth_stats_compute(bigint)"]) {
  for (const role of ["anon", "authenticated"]) {
    const allowed = (await one(`select has_function_privilege('${role}', 'public.${fn}', 'execute') as ok`)).ok;
    assert.equal(allowed, false, `${role} must not run ${fn}`);
  }
  assert.equal((await one(`select has_function_privilege('service_role', 'public.${fn}', 'execute') as ok`)).ok, true, `service_role runs ${fn}`);
}

console.log("growth cache: on-demand until filled, one moment for all three, answers from storage, failures isolated, scheduled once, service role only - ok");
