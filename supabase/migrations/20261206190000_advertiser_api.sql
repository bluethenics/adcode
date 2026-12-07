-- The advertiser API (services/api/src/advertiserApi*.ts, 2026-12-06): scoped keys, tracked
-- clicks and conversions, and the per-card delivery the API reports.
--
--   advertiser_api_keys      keys an advertiser minted on /portal/settings. Only the SHA-256 of
--                            the secret is kept; the secret itself is shown once and never stored.
--   advertiser_clicks        one row per tracked click: the click redirect (GET /v1/click/<token>)
--                            writes it and appends its id to the advertiser's link as `adcclid`.
--                            Test keys make test clicks, which share no rows with live data.
--   advertiser_conversions   what an advertiser reported against its own clicks. Never moves money.
--
-- Server-only, like every ad table: RLS forced, no policy, nothing for anon or authenticated,
-- service_role only. Every function is security definer with an empty search path. The service
-- answers 503 on these routes and leaves card links untouched while this has not run, so the code
-- may be deployed first.
begin;

create table if not exists public.advertiser_api_keys (
  key_id         text primary key check (key_id ~ '^ak_[0-9a-f]{24}$'),
  advertiser_id  text not null check (length(advertiser_id) between 1 and 128),
  -- The signed-in owner who minted it. A key stops working when they stop owning the account.
  owner_uid      text not null check (length(owner_uid) between 1 and 128),
  name           text not null check (length(name) between 1 and 60),
  -- What the list shows: the prefix and a few characters, never enough to use.
  display_prefix text not null check (length(display_prefix) between 8 and 40),
  token_hash     text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  scopes         text[] not null check (cardinality(scopes) between 1 and 3 and scopes <@ array['read', 'manage', 'ingest']::text[]),
  mode           text not null check (mode in ('live', 'test')),
  created_at     bigint not null,
  last_used_at   bigint,
  revoked_at     bigint
);
create index if not exists advertiser_api_keys_advertiser on public.advertiser_api_keys (advertiser_id);

create table if not exists public.advertiser_clicks (
  click_id       text primary key check (click_id ~ '^(c1|tc1)_[A-Za-z0-9_-]{32}$'),
  -- The serve the click came from: one click id per serve, however often it is clicked.
  serve_id       text unique check (serve_id is null or length(serve_id) between 1 and 128),
  advertiser_id  text not null check (length(advertiser_id) between 1 and 128),
  campaign_id    text check (campaign_id is null or length(campaign_id) between 1 and 128),
  creative_id    text check (creative_id is null or length(creative_id) between 1 and 128),
  test           boolean not null,
  clicked_at     bigint not null,
  check (test = (click_id like 'tc1\_%')),
  check (test or (serve_id is not null and campaign_id is not null and creative_id is not null))
);
create index if not exists advertiser_clicks_at on public.advertiser_clicks (clicked_at);

create table if not exists public.advertiser_conversions (
  advertiser_id  text not null check (length(advertiser_id) between 1 and 128),
  test           boolean not null,
  event_id       text not null check (length(event_id) between 1 and 256),
  click_id       text not null references public.advertiser_clicks (click_id) on delete cascade,
  campaign_id    text,
  creative_id    text,
  event_type     text not null check (event_type ~ '^[a-z][a-z0-9_]{0,63}$'),
  occurred_at    bigint not null,
  received_at    bigint not null,
  value_micros   bigint check (value_micros is null or value_micros between 0 and 1000000000000000),
  currency       text check (currency is null or currency ~ '^[A-Z]{3}$'),
  key_id         text not null,
  primary key (advertiser_id, test, event_id)
);
create index if not exists advertiser_conversions_occurred on public.advertiser_conversions (advertiser_id, test, occurred_at);

alter table public.advertiser_api_keys enable row level security;
alter table public.advertiser_api_keys force row level security;
alter table public.advertiser_clicks enable row level security;
alter table public.advertiser_clicks force row level security;
alter table public.advertiser_conversions enable row level security;
alter table public.advertiser_conversions force row level security;
revoke all on public.advertiser_api_keys from public, anon, authenticated;
revoke all on public.advertiser_clicks from public, anon, authenticated;
revoke all on public.advertiser_conversions from public, anon, authenticated;
grant select, insert, update on public.advertiser_api_keys to service_role;
grant select, insert, delete on public.advertiser_clicks to service_role;
grant select, insert on public.advertiser_conversions to service_role;

-- A click from the redirect: the serve's existing id when it was clicked before, else this one.
create or replace function public.record_advertiser_click(
  p_click_id text, p_serve_id text, p_advertiser_id text, p_campaign_id text, p_creative_id text, p_at bigint
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id text;
begin
  insert into public.advertiser_clicks (click_id, serve_id, advertiser_id, campaign_id, creative_id, test, clicked_at)
  values (p_click_id, p_serve_id, p_advertiser_id, p_campaign_id, p_creative_id, false, p_at)
  on conflict (serve_id) do nothing
  returning click_id into v_id;
  if v_id is null then
    select c.click_id into v_id from public.advertiser_clicks c where c.serve_id = p_serve_id and c.advertiser_id = p_advertiser_id;
  end if;
  return v_id;
end;
$$;

/*
 * One conversion, deduplicated and attributed in one statement's worth of locking:
 *   recorded         new, against a click of this advertiser in this mode, inside the window
 *   deduped          the same event id on the same click again (a retry): success, nothing new
 *   conflict         the same event id already used on another click
 *   unknown_click    no such click for this advertiser in this mode (another advertiser's looks the same)
 *   outside_window   before the click (less skew) or more than the window after it
 */
create or replace function public.record_advertiser_conversion(
  p_advertiser_id text, p_test boolean, p_key_id text, p_click_id text, p_event_id text, p_event_type text,
  p_occurred_at bigint, p_received_at bigint, p_value_micros bigint, p_currency text, p_window_ms bigint, p_skew_ms bigint
)
returns table (result text, campaign_id text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_click public.advertiser_clicks%rowtype;
  v_existing text;
  v_inserted boolean;
begin
  select * into v_click from public.advertiser_clicks c
   where c.click_id = p_click_id and c.advertiser_id = p_advertiser_id and c.test = p_test;
  if not found then
    return query select 'unknown_click'::text, null::text;
    return;
  end if;
  if p_occurred_at < v_click.clicked_at - p_skew_ms
     or p_occurred_at > v_click.clicked_at + p_window_ms
     or p_occurred_at > p_received_at + p_skew_ms then
    return query select 'outside_window'::text, null::text;
    return;
  end if;
  insert into public.advertiser_conversions (advertiser_id, test, event_id, click_id, campaign_id, creative_id, event_type,
                                             occurred_at, received_at, value_micros, currency, key_id)
  values (p_advertiser_id, p_test, p_event_id, p_click_id, v_click.campaign_id, v_click.creative_id, p_event_type,
          p_occurred_at, p_received_at, p_value_micros, p_currency, p_key_id)
  on conflict (advertiser_id, test, event_id) do nothing
  returning true into v_inserted;
  if v_inserted then
    return query select 'recorded'::text, v_click.campaign_id;
    return;
  end if;
  select c.click_id into v_existing from public.advertiser_conversions c
   where c.advertiser_id = p_advertiser_id and c.test = p_test and c.event_id = p_event_id;
  if v_existing = p_click_id then
    return query select 'deduped'::text, v_click.campaign_id;
  else
    return query select 'conflict'::text, null::text;
  end if;
end;
$$;

-- Marks a key used, at most once a minute, so a busy key is not a write per request.
create or replace function public.touch_advertiser_api_key(p_key_id text, p_now bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.advertiser_api_keys k set last_used_at = p_now
   where k.key_id = p_key_id and (k.last_used_at is null or k.last_used_at < p_now - 60000);
$$;

-- `series_for_advertiser` per card: the same receipts, the same UTC day, the same test-card filter,
-- so the API's campaign totals are the portal's numbers and its card rows add up to them.
create or replace function public.advertiser_delivery_by_card(p_advertiser_id text, p_since bigint, p_until bigint)
returns table (day text, campaign_id text, creative_id text, impressions bigint, clicks bigint, spent_micros text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    to_char(to_timestamp(r.created_at / 1000.0) at time zone 'UTC', 'YYYY-MM-DD') as day,
    r.campaign_id,
    r.creative_id,
    count(*) filter (where r.outcome <> 'click') as impressions,
    count(*) filter (where r.outcome = 'click')  as clicks,
    coalesce(sum(r.cost_micros), 0)::text        as spent_micros
  from public.receipts r
  join public.campaigns c on c.campaign_id = r.campaign_id
  where c.advertiser_id = p_advertiser_id
    and r.created_at >= p_since
    and r.created_at < p_until
    and r.cost_micros > 0
  group by 1, 2, 3
  order by 1 asc, 2 asc, 3 asc;
$$;

-- Live conversions per UTC day (of when they happened) and card, for the delivery report's column.
create or replace function public.advertiser_conversion_counts(p_advertiser_id text, p_since bigint, p_until bigint)
returns table (day text, campaign_id text, creative_id text, conversions bigint, value_micros text)
language sql
stable
security definer
set search_path = ''
as $$
  select
    to_char(to_timestamp(v.occurred_at / 1000.0) at time zone 'UTC', 'YYYY-MM-DD') as day,
    v.campaign_id,
    v.creative_id,
    count(*)                                   as conversions,
    coalesce(sum(v.value_micros), 0)::text     as value_micros
  from public.advertiser_conversions v
  where v.advertiser_id = p_advertiser_id
    and not v.test
    and v.occurred_at >= p_since
    and v.occurred_at < p_until
  group by 1, 2, 3
  order by 1 asc, 2 asc, 3 asc;
$$;

-- Clicks older than the attribution window are no longer needed, nor are conversions on test clicks.
create or replace function public.prune_advertiser_clicks()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.advertiser_clicks c
   where c.clicked_at < (extract(epoch from now()) * 1000)::bigint - 60::bigint * 86400000
     and (c.test or not exists (select 1 from public.advertiser_conversions v where v.click_id = c.click_id));
$$;

revoke all on function public.record_advertiser_click(text, text, text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.record_advertiser_conversion(text, boolean, text, text, text, text, bigint, bigint, bigint, text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.touch_advertiser_api_key(text, bigint) from public, anon, authenticated;
revoke all on function public.advertiser_delivery_by_card(text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.advertiser_conversion_counts(text, bigint, bigint) from public, anon, authenticated;
revoke all on function public.prune_advertiser_clicks() from public, anon, authenticated;
grant execute on function public.record_advertiser_click(text, text, text, text, text, bigint) to service_role;
grant execute on function public.record_advertiser_conversion(text, boolean, text, text, text, text, bigint, bigint, bigint, text, bigint, bigint) to service_role;
grant execute on function public.touch_advertiser_api_key(text, bigint) to service_role;
grant execute on function public.advertiser_delivery_by_card(text, bigint, bigint) to service_role;
grant execute on function public.advertiser_conversion_counts(text, bigint, bigint) to service_role;
grant execute on function public.prune_advertiser_clicks() to service_role;

do $$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'advertiser-clicks-prune' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('advertiser-clicks-prune', '29 4 * * *', $job$select public.prune_advertiser_clicks()$job$);
end $$;

commit;
