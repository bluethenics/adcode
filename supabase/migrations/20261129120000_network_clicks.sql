-- Clicks per ad network, and ADtention's sponsor line (2026-11-29).
--
-- services/api/src/networkClicks.ts: the sponsored page reports a click when a person clicks a
-- card's link, once per card, and the admin's traffic split shows clicks and click-through
-- beside the cards seen. services/api/src/adtentionAds.ts: the server counts each ADtention line
-- it serves in network_impressions, in the chat's working row - a new layout, 'working'.
-- Counts only, nothing here is money. Only the API (service role) reads or writes.

alter table public.network_impressions drop constraint if exists network_impressions_layout_check;
alter table public.network_impressions add constraint network_impressions_layout_check
  check (layout in ('reply', 'notification', 'banner', 'working'));

create table if not exists public.network_clicks (
  network text not null check (network ~ '^[a-z][a-z0-9-]{1,39}$'),
  card_id text not null check (card_id ~ '^[A-Za-z0-9_-]{8,80}$'),
  layout text not null check (layout in ('reply', 'notification', 'banner', 'working')),
  at_ms bigint not null,
  primary key (network, card_id)
);
create index if not exists network_clicks_at_idx on public.network_clicks (at_ms);
alter table public.network_clicks enable row level security;

create or replace function public.record_network_click(p_network text, p_card_id text, p_layout text, p_at bigint)
returns boolean language plpgsql set search_path = pg_catalog, public, pg_temp as $$
declare
  inserted integer;
begin
  insert into public.network_clicks (network, card_id, layout, at_ms)
  values (p_network, p_card_id, p_layout, p_at)
  on conflict (network, card_id) do nothing;
  get diagnostics inserted = row_count;
  return inserted = 1;
end;
$$;

-- { "<network>": { "last1d": n, "last7d": n } } for the last week.
create or replace function public.network_click_summary(p_now bigint)
returns jsonb language sql stable set search_path = pg_catalog, public, pg_temp as $$
  select coalesce((
    select jsonb_object_agg(network, jsonb_build_object('last1d', last1d, 'last7d', last7d))
    from (
      select network,
             count(*) filter (where at_ms > p_now - 86400000) as last1d,
             count(*) as last7d
      from public.network_clicks
      where at_ms > p_now - 7 * 86400000
      group by network
    ) per_network
  ), '{}'::jsonb);
$$;

revoke all on table public.network_clicks from public, anon, authenticated;
revoke all on function public.record_network_click(text, text, text, bigint) from public, anon, authenticated;
revoke all on function public.network_click_summary(bigint) from public, anon, authenticated;
grant execute on function public.record_network_click(text, text, text, bigint) to service_role;
grant execute on function public.network_click_summary(bigint) to service_role;
