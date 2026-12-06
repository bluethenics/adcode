-- Proof and traffic rules on partner-card pay (services/api/src/adTraffic.ts, 2026-12-06).
--
--   ad_safety_settings.card_proof        'off' | 'log' | 'enforce': a card pays only when ADCode's
--                                        Imprezia relay relayed its impression uuid recently, to
--                                        the same connection. Default 'log' (count, never refuse).
--   ad_safety_settings.traffic_rules     'off' | 'log' | 'enforce': headless or driven browsers,
--                                        hosting networks, and too many earning accounts on one
--                                        connection. Default 'log'.
--   ad_safety_settings.shared_network_accounts
--                                        earning accounts one connection may have in a UTC day.
--   ad_card_proofs                       impression uuids the relay relayed, with an HMAC of the
--                                        connection they went to (never an address); kept a day.
--   ad_traffic_signals                   one row per signal a claim showed; kept 30 days.
--   ad_traffic_checks                    claims checked per hour, for "share of claims".
--
-- Server-only like every money table: RLS on, no policy, service_role only. The service reads the
-- defaults and counts nothing while this has not run, so the code may be deployed first.
begin;

alter table public.ad_safety_settings
  add column if not exists card_proof text not null default 'log' check (card_proof in ('off', 'log', 'enforce')),
  add column if not exists traffic_rules text not null default 'log' check (traffic_rules in ('off', 'log', 'enforce')),
  add column if not exists shared_network_accounts integer not null default 3 check (shared_network_accounts between 1 and 50);

create table if not exists public.ad_card_proofs (
  network text not null check (network ~ '^[a-z]{2,20}$'),
  uuid text not null check (uuid ~ '^[0-9A-Fa-f-]{8,55}$'),
  network_hash text not null check (network_hash ~ '^[0-9a-f]{32}$'),
  seen_at bigint not null,
  primary key (network, uuid)
);
create index if not exists ad_card_proofs_seen_at on public.ad_card_proofs (seen_at);

create table if not exists public.ad_traffic_signals (
  id bigint generated always as identity primary key,
  uid text not null check (length(uid) between 1 and 128),
  signal text not null check (signal in ('unproven', 'other-network', 'automation', 'hosting', 'shared-network')),
  enforced boolean not null,
  at bigint not null
);
create index if not exists ad_traffic_signals_at on public.ad_traffic_signals (at);
create index if not exists ad_traffic_signals_uid_at on public.ad_traffic_signals (uid, at);

create table if not exists public.ad_traffic_checks (
  hour_start bigint primary key,
  checks bigint not null default 0
);

alter table public.ad_card_proofs enable row level security;
alter table public.ad_card_proofs force row level security;
alter table public.ad_traffic_signals enable row level security;
alter table public.ad_traffic_signals force row level security;
alter table public.ad_traffic_checks enable row level security;
alter table public.ad_traffic_checks force row level security;
revoke all on public.ad_card_proofs, public.ad_traffic_signals, public.ad_traffic_checks from public, anon, authenticated;
grant select, insert, delete on public.ad_card_proofs, public.ad_traffic_signals to service_role;
grant select, insert, update, delete on public.ad_traffic_checks to service_role;

-- The uuids of one relayed answer. A uuid already proven keeps its first connection and time.
create or replace function public.record_card_proofs(p_network text, p_uuids text[], p_hash text, p_at bigint)
returns void
language sql volatile security definer
set search_path = ''
as $$
  insert into public.ad_card_proofs (network, uuid, network_hash, seen_at)
  select p_network, u, p_hash, p_at from unnest(p_uuids[1:20]) as u
  on conflict (network, uuid) do nothing;
$$;

-- One claim checked, and the signals it showed: [{uid, signal, enforced, at}].
create or replace function public.note_ad_traffic(p_rows jsonb, p_checked boolean, p_at bigint)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  insert into public.ad_traffic_signals (uid, signal, enforced, at)
  select r->>'uid', r->>'signal', coalesce((r->>'enforced')::boolean, false), coalesce((r->>'at')::bigint, p_at)
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) as r
  limit 10;
  if p_checked then
    insert into public.ad_traffic_checks (hour_start, checks) values (p_at - (p_at % 3600000), 1)
    on conflict (hour_start) do update set checks = public.ad_traffic_checks.checks + 1;
  end if;
end
$$;

-- Each signal's last day and week, the accounts showing the most, and claims checked in a day.
create or replace function public.ad_traffic_summary(p_now bigint)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'bySignal', coalesce((
      select jsonb_object_agg(signal, jsonb_build_object('last1d', d1, 'last7d', d7, 'enforced7d', e7))
      from (
        select signal,
               count(*) filter (where at > p_now - 86400000) as d1,
               count(*) as d7,
               count(*) filter (where enforced) as e7
        from public.ad_traffic_signals where at > p_now - 7::bigint * 86400000 group by signal
      ) s), '{}'::jsonb),
    'topAccounts', coalesce((
      select jsonb_agg(jsonb_build_object('uid', uid, 'signals', n, 'last', last_at, 'kinds', kinds) order by n desc)
      from (
        select uid, count(*) as n, max(at) as last_at, array_agg(distinct signal) as kinds
        from public.ad_traffic_signals where at > p_now - 7::bigint * 86400000
        group by uid order by count(*) desc limit 20
      ) a), '[]'::jsonb),
    'checked1d', coalesce((select sum(checks) from public.ad_traffic_checks where hour_start > p_now - 86400000), 0),
    'countedAt', p_now
  );
$$;

create or replace function public.prune_ad_traffic()
returns void
language sql volatile security definer
set search_path = ''
as $$
  delete from public.ad_card_proofs where seen_at < (extract(epoch from now()) * 1000)::bigint - 86400000;
  delete from public.ad_traffic_signals where at < (extract(epoch from now()) * 1000)::bigint - 30::bigint * 86400000;
  delete from public.ad_traffic_checks where hour_start < (extract(epoch from now()) * 1000)::bigint - 30::bigint * 86400000;
$$;

revoke all on function public.record_card_proofs(text, text[], text, bigint) from public, anon, authenticated;
revoke all on function public.note_ad_traffic(jsonb, boolean, bigint) from public, anon, authenticated;
revoke all on function public.ad_traffic_summary(bigint) from public, anon, authenticated;
revoke all on function public.prune_ad_traffic() from public, anon, authenticated;
grant execute on function public.record_card_proofs(text, text[], text, bigint) to service_role;
grant execute on function public.note_ad_traffic(jsonb, boolean, bigint) to service_role;
grant execute on function public.ad_traffic_summary(bigint) to service_role;
grant execute on function public.prune_ad_traffic() to service_role;

do $$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'ad-traffic-prune' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('ad-traffic-prune', '23 4 * * *', $job$select public.prune_ad_traffic()$job$);
end $$;

commit;
