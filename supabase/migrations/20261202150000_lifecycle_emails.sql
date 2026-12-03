-- Lifecycle email (services/api/src/lifecycleEmails.ts, 2026-12-02).
--
-- Every message an account's own history calls for: the call-backs to advertisers who
-- opened an account and never launched, an unfinished top-up, a campaign with no credit,
-- the weekly results, payment failures, refunds and disputes, the first-deposit match, a
-- card in review, rejected or live, budgets at 80% and spent, and the plan renewals.
--
-- How it works:
--   * `email_lifecycle_prepare` is one rule per kind over tables that already exist. Each
--     event is written once, under a dedupe key, so a rule can run every quarter hour.
--   * Nothing is backfilled. Rules with a timestamp only see events after `lifecycle_since`
--     (this migration); rules over plain state (a budget at 80%, a rejected card) are seeded
--     below as 'skipped', so today's state never turns into a burst of old news. Past
--     advertisers who never launched get a call-back only when an administrator asks
--     (`email_lifecycle_backfill`).
--   * `account` mail (money, ads the person already runs) behaves like a receipt: no
--     marketing switch, no daily budget, stopped only by a bounce or a complaint.
--   * `updates` mail (call-backs, weekly results) waits for the sending switch, draws on the
--     shared daily budget, carries a one-click unsubscribe, keeps two days between emails
--     to one person, and is cancelled the moment the person does what it asks.
--
-- Depends on 20261202120000_first_deposit_match.sql (advertiser_offer_settings): apply that first.

alter table public.email_settings add column if not exists lifecycle_since bigint
  not null default ((extract(epoch from now()) * 1000)::bigint);

create table public.lifecycle_email_kinds (
  kind text primary key,
  category text not null check (category in ('account','updates')),
  enabled boolean not null,
  updated_at bigint,
  updated_by text
);
insert into public.lifecycle_email_kinds(kind, category, enabled) values
  ('adv-start-1d','updates',true),
  ('adv-start-4d','updates',true),
  ('adv-start-10d','updates',true),
  ('adv-checkout-left','updates',true),
  ('adv-fund-campaign','updates',true),
  ('adv-fund-campaign-3d','updates',true),
  ('adv-weekly-report','updates',true),
  ('adv-comeback','updates',true),
  ('adv-payment-failed','account',true),
  ('adv-payment-review','account',true),
  ('adv-payment-reversed','account',true),
  ('adv-payment-disputed','account',true),
  ('adv-match-granted','account',true),
  ('adv-card-in-review','account',true),
  ('adv-card-rejected','account',true),
  ('adv-campaign-live','account',true),
  ('adv-first-views','account',true),
  ('adv-budget-low','account',true),
  ('adv-budget-spent','account',true),
  ('adv-suspended','account',false),
  ('plan-payment-failed','account',true),
  ('plan-ending','account',true),
  ('plan-ended','account',true),
  ('plan-checkout-left','updates',true);

create table public.lifecycle_email_preferences (
  uid text primary key references public.users(uid) on delete cascade,
  tips boolean not null default true,
  token uuid not null default gen_random_uuid() unique,
  updated_at bigint
);

create table public.lifecycle_email_jobs (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  kind text not null references public.lifecycle_email_kinds(kind),
  uid text not null references public.users(uid) on delete cascade,
  advertiser_id text references public.advertisers(advertiser_id) on delete cascade,
  email text not null check (email = lower(email)),
  name text not null default '',
  data jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  due_at bigint not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','cancelled','skipped')),
  attempts integer not null default 0,
  lease_token uuid,
  first_attempt_at bigint, lease_until bigint, provider_id text, sent_at bigint, delivered_at bigint, last_error text
);
create index lifecycle_email_due_idx on public.lifecycle_email_jobs(due_at) where status in ('pending','sending');
create index lifecycle_email_provider_idx on public.lifecycle_email_jobs(provider_id) where provider_id is not null;
create index lifecycle_email_advertiser_idx on public.lifecycle_email_jobs(advertiser_id, kind, created_at);
create index lifecycle_email_uid_sent_idx on public.lifecycle_email_jobs(uid, sent_at) where status = 'sent';

alter table public.lifecycle_email_kinds enable row level security;
alter table public.lifecycle_email_kinds force row level security;
alter table public.lifecycle_email_preferences enable row level security;
alter table public.lifecycle_email_preferences force row level security;
alter table public.lifecycle_email_jobs enable row level security;
alter table public.lifecycle_email_jobs force row level security;
revoke all on public.lifecycle_email_kinds, public.lifecycle_email_preferences, public.lifecycle_email_jobs from public, anon, authenticated;
grant all on public.lifecycle_email_kinds, public.lifecycle_email_preferences, public.lifecycle_email_jobs to service_role;

-- Who can be written to about an advertiser account: its first owner, signed in with a verified address.
create function public.email_lifecycle_advertisers()
returns table(advertiser_id text, uid text, email text, name text, created_at bigint, status text, funded_micros bigint)
language sql stable security invoker set search_path = '' as $$
  select a.advertiser_id, u.uid, lower(u.email), a.name, a.created_at, a.status, a.funded_micros
  from public.advertisers a join public.users u on u.uid = a.owner_uids[1]
  where u.status = 'active' and u.email_verified and u.email is not null;
$$;

-- A bounce or a complaint stops everything; an unsubscribe (any topic) stops updates only.
create function public.email_lifecycle_reachable(p_uid text, p_email text, p_category text)
returns boolean language sql stable security invoker set search_path = '' as $$
  select not exists(select 1 from public.email_suppressions x
      where x.email = p_email and (p_category = 'updates' or x.reason in ('bounce','complaint')))
    and (p_category = 'account' or coalesce((select p.tips from public.lifecycle_email_preferences p where p.uid = p_uid), true));
$$;

-- Ever paid for credit (a bonus is its own 'paid' order, so it is left out).
create function public.email_lifecycle_has_paid(p_advertiser_id text, p_after bigint default 0)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.advertiser_credit_orders o
    where o.advertiser_id = p_advertiser_id and o.order_id not like 'bonus\_%'
      and o.status in ('paid','partially_reversed','reversed','disputed') and o.created_at >= p_after);
$$;

-- The first-deposit match as it stands now, for an advertiser who has never paid; else null.
create function public.email_lifecycle_offer(p_advertiser_id text, p_now bigint)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select case when p_advertiser_id is null or public.email_lifecycle_has_paid(p_advertiser_id) then null else
    (select jsonb_build_object('live', s.enabled and (s.ends_at is null or s.ends_at > p_now),
      'minimumMicros', s.minimum_micros, 'bonusMicros', s.bonus_micros, 'endsAt', s.ends_at)
     from public.advertiser_offer_settings s where s.id = 1) end;
$$;

create function public.email_lifecycle_prepare(p_now bigint, p_seed boolean default false)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  c_hour constant bigint := 3600000;
  c_day constant bigint := 86400000;
  v_since bigint;
  v_on text[];
  v_status text := case when p_seed then 'skipped' else 'pending' end;
  v_total integer := 0;
  v_n integer;
  v_today date := (to_timestamp(p_now / 1000.0) at time zone 'UTC')::date;
begin
  select lifecycle_since into v_since from public.email_settings where singleton;
  v_since := coalesce(v_since, p_now);
  select coalesce(array_agg(kind), '{}') into v_on from public.lifecycle_email_kinds where enabled or p_seed;

  -- Call-backs: an account with no campaign and nothing paid, on day 1, 4 and 10.
  if 'adv-start-1d' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, created_at, due_at, status)
    select 'adv-start-1d:' || a.advertiser_id, 'adv-start-1d', a.uid, a.advertiser_id, a.email, a.name, p_now, p_now, v_status
    from public.email_lifecycle_advertisers() a
    where a.status = 'active' and a.created_at between p_now - 7 * c_day and p_now - c_day
      and (p_seed or a.created_at >= v_since)
      and not exists(select 1 from public.campaigns c where c.advertiser_id = a.advertiser_id)
      and not public.email_lifecycle_has_paid(a.advertiser_id)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-start-4d' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, created_at, due_at, status)
    select 'adv-start-4d:' || a.advertiser_id, 'adv-start-4d', a.uid, a.advertiser_id, a.email, a.name, p_now, p_now, v_status
    from public.email_lifecycle_advertisers() a
    where a.status = 'active' and a.created_at between p_now - 14 * c_day and p_now - 4 * c_day
      and (p_seed or a.created_at >= v_since)
      and not exists(select 1 from public.campaigns c where c.advertiser_id = a.advertiser_id)
      and not public.email_lifecycle_has_paid(a.advertiser_id)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-start-10d' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, created_at, due_at, status)
    select 'adv-start-10d:' || a.advertiser_id, 'adv-start-10d', a.uid, a.advertiser_id, a.email, a.name, p_now, p_now, v_status
    from public.email_lifecycle_advertisers() a
    where a.status = 'active' and a.created_at between p_now - 30 * c_day and p_now - 10 * c_day
      and (p_seed or a.created_at >= v_since)
      and not exists(select 1 from public.campaigns c where c.advertiser_id = a.advertiser_id)
      and not public.email_lifecycle_has_paid(a.advertiser_id)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- A top-up opened and not paid: the newest one per advertiser, at most one every three days.
  if 'adv-checkout-left' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select distinct on (a.advertiser_id) 'adv-checkout-left:' || o.order_id, 'adv-checkout-left', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('orderId', o.order_id, 'amountMicros', o.amount_micros, 'orderCreatedAt', o.created_at), p_now, p_now, v_status
    from public.advertiser_credit_orders o join public.email_lifecycle_advertisers() a on a.advertiser_id = o.advertiser_id
    where a.status = 'active' and o.status in ('pending','checkout_created','cancelled') and o.order_id not like 'bonus\_%'
      and o.created_at between p_now - 3 * c_day and p_now - c_hour
      and (p_seed or o.created_at >= v_since)
      and not public.email_lifecycle_has_paid(a.advertiser_id, o.created_at)
      and not exists(select 1 from public.lifecycle_email_jobs j where j.advertiser_id = a.advertiser_id and j.kind = 'adv-checkout-left' and j.created_at > p_now - 3 * c_day)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    order by a.advertiser_id, o.created_at desc
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- A campaign built with no credit behind it: after six hours, and again after three days.
  if 'adv-fund-campaign' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select distinct on (a.advertiser_id) 'adv-fund-campaign:' || a.advertiser_id, 'adv-fund-campaign', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'budgetMicros', c.budget_micros, 'cpmMicros', c.cpm_micros), p_now, p_now, v_status
    from public.campaigns c join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where a.status = 'active' and a.funded_micros = 0 and c.status <> 'ended'
      and c.created_at between p_now - 3 * c_day and p_now - 6 * c_hour
      and (p_seed or c.created_at >= v_since)
      and not exists(select 1 from public.advertiser_credit_orders o where o.advertiser_id = a.advertiser_id and o.created_at > p_now - c_hour)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    order by a.advertiser_id, c.created_at desc
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-fund-campaign-3d' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select distinct on (a.advertiser_id) 'adv-fund-campaign-3d:' || a.advertiser_id, 'adv-fund-campaign-3d', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'budgetMicros', c.budget_micros, 'cpmMicros', c.cpm_micros), p_now, p_now, v_status
    from public.campaigns c join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where a.status = 'active' and a.funded_micros = 0 and c.status <> 'ended'
      and c.created_at between p_now - 10 * c_day and p_now - 3 * c_day
      and (p_seed or c.created_at >= v_since)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    order by a.advertiser_id, c.created_at desc
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Monday's results, once per week: the last seven days against the seven before.
  if not p_seed and 'adv-weekly-report' = any(v_on) and extract(isodow from v_today) = 1
     and not exists(select 1 from public.lifecycle_email_jobs where kind = 'adv-weekly-report' and created_at >= extract(epoch from v_today::timestamp) * 1000) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select 'adv-weekly-report:' || a.advertiser_id || ':' || to_char(v_today, 'IYYY-IW'), 'adv-weekly-report', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('views', w.views, 'clicks', w.clicks, 'spentMicros', w.spent, 'previousViews', w.previous_views, 'previousClicks', w.previous_clicks,
        'topCampaign', (select c.name from public.campaigns c join public.receipts r on r.campaign_id = c.campaign_id
            where c.advertiser_id = a.advertiser_id and r.created_at >= p_now - 7 * c_day and r.cost_micros > 0
            group by c.campaign_id, c.name order by count(*) desc limit 1),
        'activeCampaigns', (select count(*) from public.campaigns c where c.advertiser_id = a.advertiser_id and c.status = 'active')),
      p_now, p_now, v_status
    from (
      select c.advertiser_id,
        count(*) filter (where r.outcome <> 'click' and r.created_at >= p_now - 7 * c_day) as views,
        count(*) filter (where r.outcome = 'click' and r.created_at >= p_now - 7 * c_day) as clicks,
        coalesce(sum(r.cost_micros) filter (where r.created_at >= p_now - 7 * c_day), 0) as spent,
        count(*) filter (where r.outcome <> 'click' and r.created_at < p_now - 7 * c_day) as previous_views,
        count(*) filter (where r.outcome = 'click' and r.created_at < p_now - 7 * c_day) as previous_clicks
      from public.receipts r join public.campaigns c on c.campaign_id = r.campaign_id
      where r.created_at >= p_now - 14 * c_day and r.created_at < p_now and r.cost_micros > 0
      group by c.advertiser_id
    ) w join public.email_lifecycle_advertisers() a on a.advertiser_id = w.advertiser_id
    where a.status = 'active' and w.views > 0 and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Two weeks after a budget ran out, with nothing running, paid or built since.
  if 'adv-comeback' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select distinct on (a.advertiser_id) 'adv-comeback:' || j.id, 'adv-comeback', a.uid, a.advertiser_id, a.email, a.name,
      j.data, p_now, p_now, v_status
    from public.lifecycle_email_jobs j join public.email_lifecycle_advertisers() a on a.advertiser_id = j.advertiser_id
    where j.kind = 'adv-budget-spent' and j.status = 'sent' and j.sent_at between p_now - 30 * c_day and p_now - 14 * c_day
      and a.status = 'active'
      and not exists(select 1 from public.campaigns c where c.advertiser_id = a.advertiser_id and (c.status = 'active' or c.created_at > j.sent_at))
      and not public.email_lifecycle_has_paid(a.advertiser_id, j.sent_at)
      and not exists(select 1 from public.lifecycle_email_jobs x where x.advertiser_id = a.advertiser_id and x.kind = 'adv-comeback' and x.created_at > p_now - 30 * c_day)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
    order by a.advertiser_id, j.sent_at desc
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Payments: failed, held for review, refunded, disputed. One email per order and state.
  insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
  select e.kind || ':' || o.order_id || ':' || o.status, e.kind, a.uid, a.advertiser_id, a.email, a.name,
    jsonb_build_object('orderId', o.order_id, 'amountMicros', o.amount_micros, 'orderCreatedAt', o.created_at, 'state', o.status,
      'refundedMicros', (select coalesce(-sum(x.amount_micros), 0) from public.advertiser_credit_entries x where x.order_id = o.order_id and x.amount_micros < 0)),
    p_now, p_now, v_status
  from public.advertiser_credit_orders o
  join public.email_lifecycle_advertisers() a on a.advertiser_id = o.advertiser_id
  cross join lateral (select case o.status
      when 'failed' then 'adv-payment-failed' when 'review_required' then 'adv-payment-review'
      when 'reversed' then 'adv-payment-reversed' when 'partially_reversed' then 'adv-payment-reversed'
      when 'disputed' then 'adv-payment-disputed' end as kind) e
  where e.kind is not null and e.kind = any(v_on) and o.order_id not like 'bonus\_%'
    and o.updated_at between p_now - 3 * c_day and p_now
    and (p_seed or o.updated_at >= v_since)
    and public.email_lifecycle_reachable(a.uid, a.email, 'account')
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count; v_total := v_total + v_n;

  -- The first-deposit match landing.
  if 'adv-match-granted' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select 'adv-match-granted:' || x.entry_id, 'adv-match-granted', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('bonusMicros', x.amount_micros), p_now, p_now, v_status
    from public.advertiser_credit_entries x join public.email_lifecycle_advertisers() a on a.advertiser_id = x.advertiser_id
    where x.kind = 'bonus' and x.amount_micros > 0 and x.created_at between p_now - 3 * c_day and p_now
      and (p_seed or x.created_at >= v_since)
      and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Cards: still in review after ten minutes, rejected, or approved on a funded campaign.
  if 'adv-card-in-review' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select distinct on (c.campaign_id) 'adv-card-in-review:' || c.campaign_id, 'adv-card-in-review', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'headline', k.headline), p_now, p_now, v_status
    from public.creatives k join public.campaigns c on c.campaign_id = k.campaign_id
    join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where k.status = 'pending' and c.status = 'active' and a.status = 'active'
      and c.created_at between p_now - 3 * c_day and p_now - 10 * 60000
      and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    order by c.campaign_id, k.creative_id
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-card-rejected' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select 'adv-card-rejected:' || k.creative_id, 'adv-card-rejected', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'headline', k.headline), p_now, p_now, v_status
    from public.creatives k join public.campaigns c on c.campaign_id = k.campaign_id
    join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where k.status = 'rejected' and a.status = 'active'
      and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-campaign-live' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select 'adv-campaign-live:' || c.campaign_id, 'adv-campaign-live', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'budgetMicros', c.budget_micros, 'cpmMicros', c.cpm_micros,
        'headline', (select k.headline from public.creatives k where k.campaign_id = c.campaign_id and k.status = 'approved' order by k.creative_id limit 1)),
      p_now, p_now, v_status
    from public.campaigns c join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where c.status = 'active' and c.budget_micros > 0 and a.status = 'active' and a.funded_micros > 0
      and exists(select 1 from public.creatives k where k.campaign_id = c.campaign_id and k.status = 'approved')
      and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Spend milestones. First views: an advertiser's first campaign reaching about 100 paid views.
  if 'adv-first-views' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select distinct on (a.advertiser_id) 'adv-first-views:' || a.advertiser_id, 'adv-first-views', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'spentMicros', s.spent_micros, 'cpmMicros', c.cpm_micros), p_now, p_now, v_status
    from public.campaign_spend s join public.campaigns c on c.campaign_id = s.campaign_id
    join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where a.status = 'active' and c.cpm_micros > 0 and s.spent_micros >= c.cpm_micros / 10
      and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    order by a.advertiser_id, c.created_at
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-budget-low' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select 'adv-budget-low:' || c.campaign_id || ':' || c.budget_micros, 'adv-budget-low', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('campaignId', c.campaign_id, 'campaignName', c.name, 'budgetMicros', c.budget_micros, 'spentMicros', s.spent_micros), p_now, p_now, v_status
    from public.campaign_spend s join public.campaigns c on c.campaign_id = s.campaign_id
    join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
    where c.status = 'active' and a.status = 'active' and c.budget_micros >= 1000000
      and s.spent_micros * 10 >= c.budget_micros * 8 and s.spent_micros * 100 < c.budget_micros * 98
      and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-budget-spent' = any(v_on) then
    -- New finishes only, before any receipts are counted: the results query runs once per campaign.
    with due as materialized (
      select 'adv-budget-spent:' || c.campaign_id || ':' || c.budget_micros as dedupe_key, c.campaign_id, c.name as campaign_name,
        c.budget_micros, s.spent_micros, a.uid, a.advertiser_id, a.email, a.name
      from public.campaign_spend s join public.campaigns c on c.campaign_id = s.campaign_id
      join public.email_lifecycle_advertisers() a on a.advertiser_id = c.advertiser_id
      where a.status = 'active' and c.budget_micros >= 1000000 and s.spent_micros * 100 >= c.budget_micros * 98
        and not exists(select 1 from public.lifecycle_email_jobs x where x.dedupe_key = 'adv-budget-spent:' || c.campaign_id || ':' || c.budget_micros)
        and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    )
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select d.dedupe_key, 'adv-budget-spent', d.uid, d.advertiser_id, d.email, d.name,
      jsonb_build_object('campaignId', d.campaign_id, 'campaignName', d.campaign_name, 'budgetMicros', d.budget_micros, 'spentMicros', d.spent_micros,
        'views', st.impressions, 'clicks', st.clicks), p_now, p_now, v_status
    from due d cross join lateral public.stats_for_campaign(d.campaign_id) st
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'adv-suspended' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, created_at, due_at, status)
    select 'adv-suspended:' || a.advertiser_id, 'adv-suspended', a.uid, a.advertiser_id, a.email, a.name, p_now, p_now, v_status
    from public.email_lifecycle_advertisers() a
    where a.status = 'suspended' and public.email_lifecycle_reachable(a.uid, a.email, 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Plans: a renewal that could not be charged, a cancelled plan running out, a plan that ended.
  if 'plan-payment-failed' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, email, name, data, created_at, due_at, status)
    select 'plan-payment-failed:' || s.provider_subscription_id || ':' || s.period_end, 'plan-payment-failed', u.uid, lower(u.email), coalesce(u.display_name, ''),
      jsonb_build_object('plan', s.plan, 'periodEnd', nullif(s.period_end, 0), 'endsAt', s.ends_at), p_now, p_now, v_status
    from public.ai_subscriptions s join public.users u on u.uid = s.uid
    where s.status in ('on_hold','past_due') and s.updated_at between p_now - 3 * c_day and p_now
      and (p_seed or s.updated_at >= v_since)
      and u.status = 'active' and u.email_verified and u.email is not null
      and public.email_lifecycle_reachable(u.uid, lower(u.email), 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'plan-ending' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, email, name, data, created_at, due_at, status)
    select 'plan-ending:' || s.provider_subscription_id || ':' || s.ends_at, 'plan-ending', u.uid, lower(u.email), coalesce(u.display_name, ''),
      jsonb_build_object('plan', s.plan, 'endsAt', s.ends_at), p_now, p_now, v_status
    from public.ai_subscriptions s join public.users u on u.uid = s.uid
    where s.cancel_at_period_end and s.status = 'active' and s.ends_at > p_now
      and s.updated_at between p_now - 3 * c_day and p_now and (p_seed or s.updated_at >= v_since)
      and u.status = 'active' and u.email_verified and u.email is not null
      and public.email_lifecycle_reachable(u.uid, lower(u.email), 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'plan-ended' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, email, name, data, created_at, due_at, status)
    select 'plan-ended:' || s.provider_subscription_id || ':' || s.ends_at, 'plan-ended', u.uid, lower(u.email), coalesce(u.display_name, ''),
      jsonb_build_object('plan', s.plan, 'endsAt', s.ends_at), p_now, p_now, v_status
    from public.ai_subscriptions s join public.users u on u.uid = s.uid
    where s.status in ('cancelled','expired') and s.ends_at between p_now - 3 * c_day and p_now
      and (p_seed or s.ends_at >= v_since)
      and not exists(select 1 from public.ai_subscriptions o where o.uid = s.uid and o.ends_at > p_now and o.status in ('active','pending','on_hold','past_due'))
      and u.status = 'active' and u.email_verified and u.email is not null
      and public.email_lifecycle_reachable(u.uid, lower(u.email), 'account')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;
  if 'plan-checkout-left' = any(v_on) then
    insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, email, name, data, created_at, due_at, status)
    select 'plan-checkout-left:' || k.order_id, 'plan-checkout-left', u.uid, lower(u.email), coalesce(u.display_name, ''),
      jsonb_build_object('plan', k.plan), p_now, p_now, v_status
    from public.ai_plan_checkouts k join public.users u on u.uid = k.uid
    where k.created_at between p_now - 3 * c_day and p_now - c_hour and (p_seed or k.created_at >= v_since)
      and not exists(select 1 from public.ai_subscriptions o where o.uid = k.uid and (o.ends_at > p_now or o.status in ('active','pending','on_hold','past_due')))
      and u.status = 'active' and u.email_verified and u.email is not null
      and public.email_lifecycle_reachable(u.uid, lower(u.email), 'updates')
    on conflict (dedupe_key) do nothing;
    get diagnostics v_n = row_count; v_total := v_total + v_n;
  end if;

  -- Every updates email carries a one-click unsubscribe: make sure its token exists.
  insert into public.lifecycle_email_preferences(uid, updated_at)
    select distinct j.uid, p_now from public.lifecycle_email_jobs j join public.lifecycle_email_kinds k on k.kind = j.kind
    where k.category = 'updates' and j.status = 'pending'
  on conflict (uid) do nothing;
  return v_total;
end $$;

-- Whether what the email is about is still true. Checked when it is claimed and again just before sending.
create function public.email_lifecycle_still_due(p_id uuid, p_now bigint)
returns boolean language plpgsql stable security invoker set search_path = '' as $$
declare j public.lifecycle_email_jobs;
begin
  select * into j from public.lifecycle_email_jobs where id = p_id;
  if j.id is null then return false; end if;
  return case j.kind
    when 'adv-start-1d' then not exists(select 1 from public.campaigns c where c.advertiser_id = j.advertiser_id) and not public.email_lifecycle_has_paid(j.advertiser_id)
    when 'adv-start-4d' then not exists(select 1 from public.campaigns c where c.advertiser_id = j.advertiser_id) and not public.email_lifecycle_has_paid(j.advertiser_id)
    when 'adv-start-10d' then not exists(select 1 from public.campaigns c where c.advertiser_id = j.advertiser_id) and not public.email_lifecycle_has_paid(j.advertiser_id)
    when 'adv-checkout-left' then not public.email_lifecycle_has_paid(j.advertiser_id, coalesce((j.data->>'orderCreatedAt')::bigint, 0))
    when 'adv-fund-campaign' then coalesce((select a.funded_micros = 0 from public.advertisers a where a.advertiser_id = j.advertiser_id), false)
    when 'adv-fund-campaign-3d' then coalesce((select a.funded_micros = 0 from public.advertisers a where a.advertiser_id = j.advertiser_id), false)
    when 'adv-comeback' then not exists(select 1 from public.campaigns c where c.advertiser_id = j.advertiser_id and (c.status = 'active' or c.created_at > j.created_at))
      and not public.email_lifecycle_has_paid(j.advertiser_id, j.created_at)
    when 'adv-payment-failed' then not public.email_lifecycle_has_paid(j.advertiser_id, coalesce((j.data->>'orderCreatedAt')::bigint, 0))
    when 'adv-card-in-review' then exists(select 1 from public.creatives k where k.campaign_id = j.data->>'campaignId' and k.status = 'pending')
    when 'adv-budget-low' then exists(select 1 from public.campaign_spend s join public.campaigns c on c.campaign_id = s.campaign_id
      where c.campaign_id = j.data->>'campaignId' and c.status = 'active' and s.spent_micros * 100 < c.budget_micros * 98)
    when 'adv-suspended' then exists(select 1 from public.advertisers a where a.advertiser_id = j.advertiser_id and a.status = 'suspended')
    when 'plan-payment-failed' then exists(select 1 from public.ai_subscriptions s where s.uid = j.uid and s.status in ('on_hold','past_due'))
    when 'plan-ending' then exists(select 1 from public.ai_subscriptions s where s.uid = j.uid and s.cancel_at_period_end and s.status = 'active' and s.ends_at > p_now)
    when 'plan-ended' then not exists(select 1 from public.ai_subscriptions s where s.uid = j.uid and s.ends_at > p_now and s.status in ('active','pending','on_hold','past_due'))
    when 'plan-checkout-left' then not exists(select 1 from public.ai_subscriptions s where s.uid = j.uid and (s.ends_at > p_now or s.status in ('active','pending','on_hold','past_due')))
    else true end;
end $$;

-- The person and account the job was written for still exist, still own it, and can still be written to.
create function public.email_lifecycle_recipient_ok(p_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists(
    select 1 from public.lifecycle_email_jobs j
    join public.lifecycle_email_kinds k on k.kind = j.kind
    join public.users u on u.uid = j.uid
    where j.id = p_id and k.enabled and u.status = 'active' and u.email_verified and lower(u.email) = j.email
      and public.email_lifecycle_reachable(j.uid, j.email, k.category)
      and (j.advertiser_id is null or exists(select 1 from public.advertisers a where a.advertiser_id = j.advertiser_id
        and j.uid = any(a.owner_uids) and (a.status = 'active' or j.kind = 'adv-suspended'))));
$$;

create function public.email_lifecycle_claim(p_now bigint, p_limit integer default 10)
returns table(id uuid, lease_token uuid, kind text, email text, name text, data jsonb, unsubscribe_token uuid, offer jsonb)
language plpgsql security invoker set search_path = '' as $$
declare
  v_day date := (to_timestamp(p_now / 1000.0) at time zone 'UTC')::date;
  v_used integer; v_room integer; v_enabled boolean;
  v_limit integer := least(greatest(p_limit, 0), 10);
  v_account uuid[]; v_updates uuid[];
begin
  perform pg_advisory_xact_lock(726314812);
  select s.enabled into v_enabled from public.email_settings s
    where s.singleton and s.sender_verified_at is not null and length(trim(s.postal_address)) >= 10;
  if not found then return; end if;
  insert into public.email_daily_budget(day) values (v_day) on conflict do nothing;
  select b.claimed into v_used from public.email_daily_budget b where b.day = v_day for update;
  v_room := case when v_enabled then greatest(50 - v_used, 0) else 0 end;

  update public.lifecycle_email_jobs j set status = 'failed', last_error = 'retry-window-expired', lease_until = null
    where j.status in ('pending','sending')
      and (j.created_at < p_now - 604800000 or j.first_attempt_at < p_now - 82800000 or (j.attempts >= 5 and (j.status = 'pending' or j.lease_until < p_now)));

  select array_agg(c.id) into v_account from (
    select j.id from public.lifecycle_email_jobs j join public.lifecycle_email_kinds k on k.kind = j.kind
    where k.category = 'account' and j.due_at <= p_now and j.attempts < 5
      and (j.status = 'pending' or (j.status = 'sending' and j.lease_until < p_now))
    order by j.created_at, j.id for update of j skip locked limit v_limit) c;

  select array_agg(c.id) into v_updates from (
    select j.id from public.lifecycle_email_jobs j join public.lifecycle_email_kinds k on k.kind = j.kind
    where k.category = 'updates' and j.due_at <= p_now and j.attempts < 5
      and (j.status = 'pending' or (j.status = 'sending' and j.lease_until < p_now))
      -- Two days between call-backs to one person, whatever they were about.
      and not exists(select 1 from public.lifecycle_email_jobs p join public.lifecycle_email_kinds pk on pk.kind = p.kind
        where p.uid = j.uid and p.id <> j.id and pk.category = 'updates' and p.status = 'sent' and p.sent_at > p_now - 172800000)
    order by j.created_at, j.id for update of j skip locked
    limit least(v_room, v_limit - coalesce(cardinality(v_account), 0))) c;

  -- Whatever is no longer true or no longer reachable is cancelled rather than sent.
  update public.lifecycle_email_jobs j set status = 'cancelled', last_error = 'no-longer-due', lease_until = null
    where j.id = any(coalesce(v_account, '{}') || coalesce(v_updates, '{}'))
      and not (public.email_lifecycle_recipient_ok(j.id) and public.email_lifecycle_still_due(j.id, p_now));

  update public.email_daily_budget b set claimed = b.claimed + (select count(*) from public.lifecycle_email_jobs j
    where j.id = any(coalesce(v_updates, '{}')) and j.status in ('pending','sending')) where b.day = v_day;

  return query
    with claimed as (
      update public.lifecycle_email_jobs j set status = 'sending', attempts = j.attempts + 1, lease_token = gen_random_uuid(),
        first_attempt_at = coalesce(j.first_attempt_at, p_now), lease_until = p_now + 600000
      where j.id = any(coalesce(v_account, '{}') || coalesce(v_updates, '{}')) and j.status in ('pending','sending')
      returning j.*
    )
    select c.id, c.lease_token, c.kind, c.email, c.name, c.data,
      (select p.token from public.lifecycle_email_preferences p join public.lifecycle_email_kinds k on k.kind = c.kind
        where p.uid = c.uid and k.category = 'updates'),
      public.email_lifecycle_offer(c.advertiser_id, p_now)
    from claimed c order by c.created_at, c.id;
end $$;

create function public.email_lifecycle_eligible(p_id uuid, p_lease uuid, p_now bigint)
returns boolean language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.lifecycle_email_jobs j
      where j.id = p_id and j.status = 'sending' and j.lease_token = p_lease and j.lease_until >= p_now and j.first_attempt_at >= p_now - 82800000)
    and exists(select 1 from public.email_settings s where s.singleton and s.sender_verified_at is not null and length(trim(s.postal_address)) >= 10)
    and public.email_lifecycle_recipient_ok(p_id) and public.email_lifecycle_still_due(p_id, p_now);
$$;

create function public.email_lifecycle_finish(p_id uuid, p_lease uuid, p_provider_id text, p_retry boolean, p_code text, p_now bigint)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_provider_id is not null then
    update public.lifecycle_email_jobs set status = 'sent', provider_id = p_provider_id, sent_at = p_now, lease_until = null, last_error = null
      where id = p_id and lease_token = p_lease;
    perform public.email_reconcile(p_provider_id);
  elsif p_code = 'no-longer-due' then
    update public.lifecycle_email_jobs set status = 'cancelled', lease_until = null, last_error = p_code where id = p_id and lease_token = p_lease;
  else
    update public.lifecycle_email_jobs set status = case when p_retry and attempts < 5 then 'pending' else 'failed' end,
      due_at = p_now + least(21600000, 60000 * (2 ^ attempts)::bigint), lease_until = null, last_error = p_code
      where id = p_id and lease_token = p_lease and status = 'sending';
  end if;
end $$;

-- The unsubscribe link in every updates email: call-backs and reports stop; receipts and payment notices do not.
create function public.email_lifecycle_unsubscribe(p_token uuid, p_now bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_uid text;
begin
  update public.lifecycle_email_preferences set tips = false, updated_at = p_now where token = p_token returning uid into v_uid;
  if v_uid is null then return; end if;
  update public.lifecycle_email_jobs j set status = 'cancelled', lease_until = null, last_error = 'unsubscribed'
    from public.lifecycle_email_kinds k
    where k.kind = j.kind and k.category = 'updates' and j.uid = v_uid and j.status in ('pending','sending');
end $$;

-- Admin > Money > Emails: each kind, its switch, and the last 30 days.
create function public.email_lifecycle_stats(p_now bigint)
returns table(kind text, category text, enabled boolean, pending bigint, sent_30d bigint, delivered_30d bigint, failed_30d bigint, last_sent_at bigint)
language sql stable security invoker set search_path = '' as $$
  select k.kind, k.category, k.enabled,
    count(j.id) filter (where j.status in ('pending','sending')),
    count(j.id) filter (where j.status = 'sent' and j.sent_at > p_now - 2592000000),
    count(j.id) filter (where j.delivered_at > p_now - 2592000000),
    count(j.id) filter (where j.status = 'failed' and j.created_at > p_now - 2592000000),
    max(j.sent_at)
  from public.lifecycle_email_kinds k left join public.lifecycle_email_jobs j on j.kind = k.kind
  group by k.kind, k.category, k.enabled order by k.kind;
$$;

create function public.email_lifecycle_set_kind(p_kind text, p_enabled boolean, p_by text, p_now bigint)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.lifecycle_email_kinds set enabled = p_enabled, updated_at = p_now, updated_by = p_by where kind = p_kind;
  if not found then return false; end if;
  if not p_enabled then
    update public.lifecycle_email_jobs set status = 'cancelled', lease_until = null, last_error = 'kind-turned-off'
      where kind = p_kind and status = 'pending';
  end if;
  return true;
end $$;

-- Advertisers who opened an account before these emails existed and never launched. Never
-- written to automatically: an administrator sees the count and chooses to send.
create function public.email_lifecycle_backfill(p_now bigint, p_send boolean)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_since bigint; v_n integer;
begin
  select lifecycle_since into v_since from public.email_settings where singleton;
  if not p_send then
    select count(*) into v_n from public.email_lifecycle_advertisers() a
      where a.status = 'active' and a.created_at < coalesce(v_since, p_now) and a.created_at > p_now - 15552000000
        and not exists(select 1 from public.campaigns c where c.advertiser_id = a.advertiser_id)
        and not public.email_lifecycle_has_paid(a.advertiser_id)
        and not exists(select 1 from public.lifecycle_email_jobs j where j.dedupe_key = 'adv-start-4d:' || a.advertiser_id)
        and public.email_lifecycle_reachable(a.uid, a.email, 'updates');
    return v_n;
  end if;
  insert into public.lifecycle_email_jobs(dedupe_key, kind, uid, advertiser_id, email, name, data, created_at, due_at, status)
    select 'adv-start-4d:' || a.advertiser_id, 'adv-start-4d', a.uid, a.advertiser_id, a.email, a.name,
      jsonb_build_object('backfill', true), p_now, p_now, 'pending'
    from public.email_lifecycle_advertisers() a
    where a.status = 'active' and a.created_at < coalesce(v_since, p_now) and a.created_at > p_now - 15552000000
      and not exists(select 1 from public.campaigns c where c.advertiser_id = a.advertiser_id)
      and not public.email_lifecycle_has_paid(a.advertiser_id)
      and public.email_lifecycle_reachable(a.uid, a.email, 'updates')
  on conflict (dedupe_key) do nothing;
  get diagnostics v_n = row_count;
  insert into public.lifecycle_email_preferences(uid, updated_at)
    select distinct j.uid, p_now from public.lifecycle_email_jobs j where j.kind = 'adv-start-4d' and j.status = 'pending'
  on conflict (uid) do nothing;
  return v_n;
end $$;

-- Webhooks: the earlier chain handles every other kind of email; lifecycle jobs are added here.
alter function public.email_apply_event(text,text,text,bigint) rename to email_apply_event_before_lifecycle;
create function public.email_apply_event(p_id text, p_type text, p_provider_id text, p_now bigint)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_email text; v_uid text;
begin
  if exists(select 1 from public.email_webhook_events where id = p_id and processed) then return; end if;
  perform public.email_apply_event_before_lifecycle(p_id, p_type, p_provider_id, p_now);
  select email, uid into v_email, v_uid from public.lifecycle_email_jobs where provider_id = p_provider_id;
  if v_email is null then return; end if;
  if p_type = 'email.delivered' then
    update public.lifecycle_email_jobs set delivered_at = coalesce(delivered_at, p_now) where provider_id = p_provider_id;
  elsif p_type in ('email.bounced','email.complained') then
    insert into public.email_suppressions values (v_email, case when p_type = 'email.complained' then 'complaint' else 'bounce' end, p_now)
      on conflict (email) do update set reason = excluded.reason;
    update public.lifecycle_email_preferences set tips = false, updated_at = p_now where uid = v_uid;
    update public.lifecycle_email_jobs set status = 'cancelled', lease_until = null, last_error = 'suppressed'
      where email = v_email and status in ('pending','sending');
  end if;
  update public.email_webhook_events set processed = true where id = p_id;
end $$;

revoke execute on function
  public.email_lifecycle_advertisers(), public.email_lifecycle_reachable(text,text,text), public.email_lifecycle_has_paid(text,bigint),
  public.email_lifecycle_offer(text,bigint), public.email_lifecycle_prepare(bigint,boolean), public.email_lifecycle_still_due(uuid,bigint),
  public.email_lifecycle_recipient_ok(uuid), public.email_lifecycle_claim(bigint,integer), public.email_lifecycle_eligible(uuid,uuid,bigint),
  public.email_lifecycle_finish(uuid,uuid,text,boolean,text,bigint), public.email_lifecycle_unsubscribe(uuid,bigint),
  public.email_lifecycle_stats(bigint), public.email_lifecycle_set_kind(text,boolean,text,bigint), public.email_lifecycle_backfill(bigint,boolean),
  public.email_apply_event_before_lifecycle(text,text,text,bigint), public.email_apply_event(text,text,text,bigint)
  from public, anon, authenticated;
grant execute on function
  public.email_lifecycle_advertisers(), public.email_lifecycle_reachable(text,text,text), public.email_lifecycle_has_paid(text,bigint),
  public.email_lifecycle_offer(text,bigint), public.email_lifecycle_prepare(bigint,boolean), public.email_lifecycle_still_due(uuid,bigint),
  public.email_lifecycle_recipient_ok(uuid), public.email_lifecycle_claim(bigint,integer), public.email_lifecycle_eligible(uuid,uuid,bigint),
  public.email_lifecycle_finish(uuid,uuid,text,boolean,text,bigint), public.email_lifecycle_unsubscribe(uuid,bigint),
  public.email_lifecycle_stats(bigint), public.email_lifecycle_set_kind(text,boolean,text,bigint), public.email_lifecycle_backfill(bigint,boolean),
  public.email_apply_event_before_lifecycle(text,text,text,bigint), public.email_apply_event(text,text,text,bigint)
  to service_role;

-- Today's state is history, not news: everything currently true is recorded as already handled.
select public.email_lifecycle_prepare((extract(epoch from now()) * 1000)::bigint, true);
