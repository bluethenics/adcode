-- Admin Analytics showed "Retry" more often than figures (reported 2026-12-04).
--
-- `growth_sightings()` re-reads every serve, activity day and milestone, and groups every row of
-- `ai_model_requests`, on each call. Three callers ran it on demand: the homepage counter
-- (`developer_counts`, once per visit), and the admin Growth tab (`growth_stats` and
-- `read_growth_day_baseline`, in parallel). On 2026-12-04 the database log held 306 "canceling
-- statement due to statement timeout" in 24 hours - 266 from the homepage counter, 33 from the
-- admin figures - so the counter's load starved the admin page, which then timed out too.
--
-- The same cure as `live_impressions` (20261020190000): count in the background, answer from a
-- stored row. pg_cron counts all three every 10 minutes under its own statement timeout; the
-- functions keep their names and arguments, so the API calls them unchanged and simply gets an
-- answer at once. Each answer carries `cachedAt` (the moment the figures were counted), which the
-- API reports as "As of". The original functions are kept, renamed `*_compute`, unchanged.
--
-- Until the first background count lands, the functions count on demand exactly as before.
begin;

create table if not exists public.growth_cache (
  name text primary key check (name in ('growth_stats', 'developer_counts', 'growth_day_baseline')),
  -- The moment (ms) the figures describe: `p_now` for the counts, `p_at` for the baseline.
  as_of bigint not null,
  value jsonb not null,
  computed_at timestamptz not null default now(),
  took_ms integer
);
alter table public.growth_cache enable row level security;
revoke all on public.growth_cache from anon, authenticated;
grant all on public.growth_cache to service_role;

-- The original counts, unchanged, under their own names (grants move with them).
do $$
begin
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'growth_stats_compute') then
    alter function public.growth_stats(bigint) rename to growth_stats_compute;
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'developer_counts_compute') then
    alter function public.developer_counts(bigint) rename to developer_counts_compute;
  end if;
  if not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'read_growth_day_baseline_compute') then
    alter function public.read_growth_day_baseline(bigint) rename to read_growth_day_baseline_compute;
  end if;
end $$;

/*
 * Counts all three at one moment, so the day-on-day change compares like with like. Each is its
 * own subtransaction: one that fails keeps its last stored figures and the others still land.
 * Only one runs at a time; a second caller returns at once.
 */
create or replace function public.refresh_growth_cache()
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_now bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_at bigint;
  v_started timestamptz;
  v_value jsonb;
  v_report jsonb := '{}'::jsonb;
  v_name text;
begin
  if not pg_try_advisory_xact_lock(hashtext('public.growth_cache')) then
    return jsonb_build_object('skipped', 'another refresh is running');
  end if;
  foreach v_name in array array['growth_stats', 'developer_counts', 'growth_day_baseline'] loop
    begin
      v_started := clock_timestamp();
      v_at := case when v_name = 'growth_day_baseline' then v_now - 86400000 else v_now end;
      v_value := case v_name
        when 'growth_stats' then public.growth_stats_compute(v_at)
        when 'developer_counts' then public.developer_counts_compute(v_at)
        else public.read_growth_day_baseline_compute(v_at)
      end;
      insert into public.growth_cache (name, as_of, value, computed_at, took_ms)
      values (v_name, v_at, v_value, now(), (extract(epoch from clock_timestamp() - v_started) * 1000)::integer)
      on conflict (name) do update
        set as_of = excluded.as_of, value = excluded.value, computed_at = excluded.computed_at, took_ms = excluded.took_ms;
      v_report := v_report || jsonb_build_object(v_name, (extract(epoch from clock_timestamp() - v_started) * 1000)::integer);
    exception when others then
      v_report := v_report || jsonb_build_object(v_name, sqlerrm);
    end;
  end loop;
  return v_report;
end
$$;

-- Same names, arguments and return type as before. Stored figures when there are any.
create or replace function public.growth_stats(p_now bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_cached public.growth_cache%rowtype;
begin
  select * into v_cached from public.growth_cache where name = 'growth_stats';
  if found then return v_cached.value || jsonb_build_object('cachedAt', v_cached.as_of); end if;
  return public.growth_stats_compute(p_now);
end
$$;

create or replace function public.developer_counts(p_now bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_cached public.growth_cache%rowtype;
begin
  select * into v_cached from public.growth_cache where name = 'developer_counts';
  if found then return v_cached.value || jsonb_build_object('cachedAt', v_cached.as_of); end if;
  return public.developer_counts_compute(p_now);
end
$$;

-- The baseline counted with the stored figures (a day before them), whatever `p_at` asks for:
-- the change shown is then between two counts taken exactly a day apart.
create or replace function public.read_growth_day_baseline(p_at bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_cached public.growth_cache%rowtype;
begin
  select * into v_cached from public.growth_cache where name = 'growth_day_baseline';
  if found then return v_cached.value || jsonb_build_object('cachedAt', v_cached.as_of); end if;
  return public.read_growth_day_baseline_compute(p_at);
end
$$;

revoke all on function public.refresh_growth_cache() from public, anon, authenticated;
revoke all on function public.growth_stats(bigint) from public, anon, authenticated;
revoke all on function public.developer_counts(bigint) from public, anon, authenticated;
revoke all on function public.read_growth_day_baseline(bigint) from public, anon, authenticated;
grant execute on function public.refresh_growth_cache() to service_role;
grant execute on function public.growth_stats(bigint) to service_role;
grant execute on function public.developer_counts(bigint) to service_role;
grant execute on function public.read_growth_day_baseline(bigint) to service_role;

do $$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'growth-cache' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('growth-cache', '*/10 * * * *', $job$set statement_timeout = '10min'; select public.refresh_growth_cache()$job$);
end $$;

commit;
