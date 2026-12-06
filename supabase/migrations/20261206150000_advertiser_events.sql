-- What advertisers change after they start (services/api/src/advertiserBehaviour.ts, 2026-12-06).
--
--   advertiser_events            one row per change no other table keeps: a campaign paused, set
--                                live again or ended (with the reason the advertiser tapped, if
--                                any), and budget moved between campaigns. The advertiser's id
--                                and the campaign's, never an email, a name or a domain.
--   advertiser_behaviour_rows    the rows Admin > Advertisers > Behaviour is built from: the
--                                advertisers who opened since p_since and what their own tables
--                                hold (campaigns, cards, credit orders without the match's
--                                bonus orders, spend), and the changes since p_since.
--
-- Server-only: RLS on, no policy, service_role only. The API answers without the events while
-- this has not run (the funnel then has no changes), so the code may be deployed first.
begin;

create table if not exists public.advertiser_events (
  id bigint generated always as identity primary key,
  advertiser_id text not null check (length(advertiser_id) between 1 and 128),
  campaign_id text not null check (length(campaign_id) between 1 and 128),
  kind text not null check (kind in ('campaign-paused', 'campaign-resumed', 'campaign-ended', 'budget-moved')),
  reason text check (reason in ('results', 'budget', 'testing', 'creative', 'season', 'other')),
  amount_micros bigint check (amount_micros is null or amount_micros >= 0),
  at bigint not null
);
create index if not exists advertiser_events_at on public.advertiser_events (at);
create index if not exists advertiser_events_advertiser_at on public.advertiser_events (advertiser_id, at);

alter table public.advertiser_events enable row level security;
alter table public.advertiser_events force row level security;
revoke all on public.advertiser_events from public, anon, authenticated;
grant select, insert, delete on public.advertiser_events to service_role;

create or replace function public.advertiser_behaviour_rows(p_since bigint)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with cohort as (
    select advertiser_id, created_at, status from public.advertisers where created_at >= p_since
  )
  select jsonb_build_object(
    'advertisers', coalesce((select jsonb_agg(jsonb_build_object('advertiserId', a.advertiser_id, 'createdAt', a.created_at, 'suspended', a.status = 'suspended')) from cohort a), '[]'::jsonb),
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object('advertiserId', c.advertiser_id, 'createdAt', c.created_at, 'status', c.status,
        'cpmMicros', c.cpm_micros::text, 'budgetMicros', c.budget_micros::text, 'tags', cardinality(c.target_tags),
        'spentMicros', coalesce(s.spent_micros, 0)::text))
      from public.campaigns c join cohort a on a.advertiser_id = c.advertiser_id
      left join public.campaign_spend s on s.campaign_id = c.campaign_id), '[]'::jsonb),
    'creatives', coalesce((
      select jsonb_agg(jsonb_build_object('advertiserId', c.advertiser_id, 'status', k.status))
      from public.creatives k join public.campaigns c on c.campaign_id = k.campaign_id join cohort a on a.advertiser_id = c.advertiser_id), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object('advertiserId', o.advertiser_id, 'createdAt', o.created_at, 'status', o.status, 'amountMicros', o.amount_micros::text))
      from public.advertiser_credit_orders o join cohort a on a.advertiser_id = o.advertiser_id
      where o.order_id not like 'bonus\_%'), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object('advertiserId', e.advertiser_id, 'campaignId', e.campaign_id, 'kind', e.kind, 'reason', e.reason,
        'amountMicros', e.amount_micros::text, 'at', e.at))
      from (select * from public.advertiser_events where at >= p_since order by at desc limit 5000) e), '[]'::jsonb)
  );
$$;

revoke all on function public.advertiser_behaviour_rows(bigint) from public, anon, authenticated;
grant execute on function public.advertiser_behaviour_rows(bigint) to service_role;

commit;
