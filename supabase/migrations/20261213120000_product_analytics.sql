-- Product analytics from ADCode 3.x (services/api/src/productAnalytics.ts): daily totals per
-- event, provider, model and one detail, and which hashed install ids were active on a day.
-- No account, prompt, code, path or free text can be stored. The app's opt-out (Settings ->
-- About -> Share anonymous usage stats, DO_NOT_TRACK, or ADCODE_TELEMETRY_ENABLED=false) stops
-- the events at the source.
create table public.product_usage_daily (
  day date not null,
  event text not null check (event in (
    'server.boot.heartbeat', 'client.turn.requested', 'client.thread.started',
    'provider.request.completed', 'mcp.tool.invoked', 'mcp.delegated_task.finished', 'feature.used')),
  provider text not null default '' check (length(provider) <= 80),
  model text not null default '' check (length(model) <= 80),
  detail text not null default '' check (length(detail) <= 80),
  surface text not null default '' check (length(surface) <= 80),
  count bigint not null default 0 check (count >= 0),
  failures bigint not null default 0 check (failures >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  cached_input_tokens bigint not null default 0 check (cached_input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  reasoning_tokens bigint not null default 0 check (reasoning_tokens >= 0),
  duration_ms bigint not null default 0 check (duration_ms >= 0),
  primary key (day, event, provider, model, detail, surface)
);

create table public.product_installs_daily (
  day date not null,
  install_id text not null check (install_id ~ '^[0-9a-f]{16,128}$'),
  platform text not null default '' check (length(platform) <= 80),
  app_version text not null default '' check (length(app_version) <= 80),
  primary key (day, install_id)
);

create table public.product_install_providers_daily (
  day date not null,
  provider text not null check (length(provider) <= 80),
  install_id text not null check (install_id ~ '^[0-9a-f]{16,128}$'),
  primary key (day, provider, install_id)
);

-- Batches already counted, so the app's retry after a lost answer is not counted twice.
create table public.product_batches (
  batch_key text primary key check (length(batch_key) <= 120),
  seen_at timestamptz not null default now()
);

alter table public.product_usage_daily enable row level security;
alter table public.product_installs_daily enable row level security;
alter table public.product_install_providers_daily enable row level security;
alter table public.product_batches enable row level security;
revoke all on public.product_usage_daily, public.product_installs_daily,
  public.product_install_providers_daily, public.product_batches from anon, authenticated;
grant select on public.product_usage_daily, public.product_installs_daily,
  public.product_install_providers_daily to service_role;

-- One batch, atomically. Returns false when the batch was already recorded.
create or replace function public.record_product_events(
  p_batch_key text, p_rows jsonb, p_installs jsonb, p_install_providers jsonb
) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.product_batches (batch_key) values (p_batch_key) on conflict do nothing;
  if not found then return false; end if;

  insert into public.product_usage_daily as t (day, event, provider, model, detail, surface, count,
    failures, input_tokens, cached_input_tokens, output_tokens, reasoning_tokens, duration_ms)
  select (r->>'day')::date, r->>'event', r->>'provider', r->>'model', r->>'detail', r->>'surface',
    (r->>'count')::bigint, (r->>'failures')::bigint, (r->>'inputTokens')::bigint,
    (r->>'cachedInputTokens')::bigint, (r->>'outputTokens')::bigint,
    (r->>'reasoningTokens')::bigint, (r->>'durationMs')::bigint
  from jsonb_array_elements(p_rows) as r
  on conflict (day, event, provider, model, detail, surface) do update set
    count = t.count + excluded.count,
    failures = t.failures + excluded.failures,
    input_tokens = t.input_tokens + excluded.input_tokens,
    cached_input_tokens = t.cached_input_tokens + excluded.cached_input_tokens,
    output_tokens = t.output_tokens + excluded.output_tokens,
    reasoning_tokens = t.reasoning_tokens + excluded.reasoning_tokens,
    duration_ms = t.duration_ms + excluded.duration_ms;

  insert into public.product_installs_daily as t (day, install_id, platform, app_version)
  select (r->>'day')::date, r->>'installId', r->>'platform', r->>'appVersion'
  from jsonb_array_elements(p_installs) as r
  on conflict (day, install_id) do update set
    platform = coalesce(nullif(excluded.platform, ''), t.platform),
    app_version = coalesce(nullif(excluded.app_version, ''), t.app_version);

  insert into public.product_install_providers_daily (day, provider, install_id)
  select (r->>'day')::date, r->>'provider', r->>'installId'
  from jsonb_array_elements(p_install_providers) as r
  on conflict do nothing;

  return true;
end;
$$;
revoke all on function public.record_product_events(text, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.record_product_events(text, jsonb, jsonb, jsonb) to service_role;

-- Distinct installs over a range: per day, in all, and by platform, version and provider.
create or replace function public.product_install_stats(p_start date, p_end date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'unique', (select count(distinct install_id) from public.product_installs_daily
      where day >= p_start and day < p_end),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'installs', d.n) order by d.day)
      from (select day, count(*) as n from public.product_installs_daily
        where day >= p_start and day < p_end group by day) as d), '[]'::jsonb),
    'byPlatform', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'installs', x.n) order by x.n desc)
      from (select coalesce(nullif(platform, ''), 'unknown') as name, count(distinct install_id) as n
        from public.product_installs_daily where day >= p_start and day < p_end group by 1) as x), '[]'::jsonb),
    'byVersion', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'installs', x.n) order by x.n desc)
      from (select coalesce(nullif(app_version, ''), 'unknown') as name, count(distinct install_id) as n
        from public.product_installs_daily where day >= p_start and day < p_end group by 1) as x), '[]'::jsonb),
    'byProvider', coalesce((select jsonb_agg(jsonb_build_object('name', x.provider, 'installs', x.n) order by x.n desc)
      from (select provider, count(distinct install_id) as n from public.product_install_providers_daily
        where day >= p_start and day < p_end group by 1) as x), '[]'::jsonb)
  );
$$;
revoke all on function public.product_install_stats(date, date) from public, anon, authenticated;
grant execute on function public.product_install_stats(date, date) to service_role;

-- Totals are kept for two years, install-days for 400 days, batch keys for three days.
-- Runs daily through Supabase Cron.
create or replace function public.purge_product_analytics() returns void
language sql security definer set search_path = '' as $$
  delete from public.product_batches where seen_at < now() - interval '3 days';
  delete from public.product_installs_daily where day < (now() - interval '400 days')::date;
  delete from public.product_install_providers_daily where day < (now() - interval '400 days')::date;
  delete from public.product_usage_daily where day < (now() - interval '730 days')::date;
$$;
revoke all on function public.purge_product_analytics() from public, anon, authenticated;
grant execute on function public.purge_product_analytics() to service_role;

do $schedule$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'product-analytics-purge' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('product-analytics-purge', '41 4 * * *', $job$select public.purge_product_analytics()$job$);
end;
$schedule$;
