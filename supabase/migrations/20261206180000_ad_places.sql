-- The desktop places a due sponsored card may appear (services/api/src/adPlaces.ts, 2026-12-06):
-- new chat, the Running now box, the Vibe sidebar footer, after a long terminal command.
--
--   ad_safety_settings.places_off   places an administrator turned off for everyone (Admin > Ads >
--                                   Safety). Apps read it from GET /v1/ads/places; empty = all on.
--   ad_place_views                  one row per receipt an app sent for a card drawn in a place, so
--                                   Admin can show views and clicks by place. What the app reported,
--                                   not what was paid; kept 90 days.
--
-- Server-only, like every ad table: no policy, service_role only. The service answers "all on" and
-- skips recording while this has not run, so it may be deployed first.
begin;

alter table public.ad_safety_settings
  add column if not exists places_off text[] not null default '{}'
    check (places_off <@ array['new-chat', 'running-now', 'sidebar', 'terminal']::text[]);

create table if not exists public.ad_place_views (
  uid text not null check (length(uid) between 1 and 128),
  receipt_id text not null check (length(receipt_id) between 1 and 128),
  placement text not null check (placement in ('new-chat', 'running-now', 'sidebar', 'terminal')),
  outcome text not null check (outcome in ('impression', 'click')),
  at bigint not null,
  primary key (uid, receipt_id)
);
create index if not exists ad_place_views_at on public.ad_place_views (at);

alter table public.ad_place_views enable row level security;
alter table public.ad_place_views force row level security;
revoke all on public.ad_place_views from public, anon, authenticated;
grant select, insert, delete on public.ad_place_views to service_role;

-- Views (1 and 7 days), clicks and accounts (7 days) per place, for Admin > Ad safety.
create or replace function public.ad_place_summary(p_now bigint)
returns table (placement text, views1d bigint, views7d bigint, clicks7d bigint, accounts7d bigint)
language sql
stable
security definer
set search_path = public
as $$
  select v.placement,
         count(*) filter (where v.outcome = 'impression' and v.at > p_now - 86400000),
         count(*) filter (where v.outcome = 'impression'),
         count(*) filter (where v.outcome = 'click'),
         count(distinct v.uid)
    from public.ad_place_views v
   where v.at > p_now - 7 * 86400000 and v.at <= p_now
   group by v.placement;
$$;
revoke all on function public.ad_place_summary(bigint) from public, anon, authenticated;
grant execute on function public.ad_place_summary(bigint) to service_role;

-- Kept 90 days, trimmed daily (as the other ad tables are).
create or replace function public.prune_ad_place_views()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.ad_place_views where at < (extract(epoch from now()) * 1000)::bigint - 90::bigint * 86400000;
$$;
revoke all on function public.prune_ad_place_views() from public, anon, authenticated;
grant execute on function public.prune_ad_place_views() to service_role;

do $$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'ad-place-views-prune' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('ad-place-views-prune', '17 4 * * *', $job$select public.prune_ad_place_views()$job$);
end $$;

commit;
