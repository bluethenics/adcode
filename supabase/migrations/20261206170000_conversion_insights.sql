-- Conversion insights: the website's conversion funnel, desktop activation, and the home
-- page's lead button as an admin choice.
--
--   website_events.country       the visitor's country as Cloudflare saw it (two letters),
--                                stamped by the API, never sent by the browser.
--   read_website_conversion      per visit: landing page, channel, country, device; then
--                                clicked a call to action (browser / desktop / advertise),
--                                created an account, created a campaign. By landing page,
--                                channel, country, device, button and UTC day.
--                                Spec: services/api/src/websiteConversion.ts.
--   read_activation_summary      desktop activation from the retention rollup's per-account
--                                rows (retention_users): funnel, time to each first step,
--                                own models, agent runs, feature adoption, where installs stop.
--                                Shape: services/api/src/activation.ts (ActivationSummary).
--   site_home_settings           one row: which home page button leads.
--
-- Nothing here changes how events are recorded or rolled up. Activation events are stored in
-- retention_events by record_retention_events like any retention event, and the hourly rollup
-- already keeps the first time and a count for every name.

-- ── Website: country ─────────────────────────────────────────────────────────────────────
alter table public.website_events
  add column if not exists country text check (country is null or country ~ '^[A-Z]{2}$');

-- ── Website: the conversion funnel ───────────────────────────────────────────────────────
create or replace function public.read_website_conversion(p_start bigint, p_end bigint)
returns jsonb language sql stable set search_path to 'public' set work_mem to '64MB' as $conv$
with e as materialized (
  select session, name, path, source, device, country, coalesce(placement, '') as placement,
    coalesce(occurred_at, received_at) as at
  from public.website_events
  -- occurred_at is at most a day before received_at, so the index on received_at bounds the scan.
  where received_at >= p_start and received_at < p_end + 86400000
    and coalesce(occurred_at, received_at) >= p_start and coalesce(occurred_at, received_at) < p_end
), landed as (
  -- A visit's first page view: where it landed and where it came from.
  select distinct on (session) session, path as landing, source, device, country, at
  from e where name = 'page_view' order by session, at, path
), steps as (
  select l.session, l.landing, l.source, l.device, coalesce(l.country, '') as country,
    to_char(to_timestamp(l.at / 1000.0) at time zone 'UTC', 'YYYY-MM-DD') as day,
    bool_or(x.name = 'web_app_open') as browser,
    bool_or(x.name in ('desktop_app_click', 'download_click', 'install_copy', 'send_to_desktop')) as desktop,
    bool_or(x.name = 'advertise_click' or (x.name = 'page_view' and x.path in ('/portal', '/portal/campaigns/new'))) as advertise,
    bool_or(x.name in ('sign_up', 'advertiser_created')) as account,
    bool_or(x.name = 'campaign_created') as campaign
  from landed l left join e x on x.session = l.session and x.at >= l.at
  group by l.session, l.landing, l.source, l.device, l.country, l.at
), s as (
  select *, (browser or desktop or advertise) as cta from steps
), counted as (
  -- One row per breakdown and label: an account or campaign counts in visits that also pressed a button.
  select k, label, count(*) as landed,
    count(*) filter (where cta) as cta,
    count(*) filter (where browser) as browser,
    count(*) filter (where desktop) as desktop,
    count(*) filter (where advertise) as advertise,
    count(*) filter (where cta and account) as account,
    count(*) filter (where cta and campaign) as campaign
  from (
    select 'landing' as k, landing as label, * from s
    union all select 'channel', source, * from s
    union all select 'country', country, * from s
    union all select 'device', device, * from s
    union all select 'day', day, * from s
  ) b group by k, label
), top as (
  select *, row_number() over (partition by k order by landed desc, label) as rn from counted
), buttons as (
  -- Which button each call to action came from, for the variant test of the lead button.
  select x.name || ':' || x.placement as label, count(distinct x.session) as sessions
  from e x join landed l using (session)
  where x.name in ('web_app_open', 'desktop_app_click', 'download_click', 'install_copy', 'send_to_desktop', 'advertise_click')
  group by 1
)
select jsonb_build_object(
  'totals', (select jsonb_build_object(
      'landed', count(*), 'cta', count(*) filter (where cta), 'browser', count(*) filter (where browser),
      'desktop', count(*) filter (where desktop), 'advertise', count(*) filter (where advertise),
      'account', count(*) filter (where cta and account), 'campaign', count(*) filter (where cta and campaign)) from s),
  'breakdowns', coalesce((select jsonb_object_agg(k, items) from (
      select k, jsonb_agg(jsonb_build_object('label', label, 'landed', landed, 'cta', cta, 'browser', browser, 'desktop', desktop,
        'advertise', advertise, 'account', account, 'campaign', campaign) order by landed desc, label) as items
      from top where rn <= 500 group by k) r), '{}'::jsonb),
  'buttons', coalesce((select jsonb_agg(jsonb_build_object('label', label, 'sessions', sessions) order by sessions desc, label) from buttons), '[]'::jsonb)
);
$conv$;

revoke all on function public.read_website_conversion(bigint, bigint) from public, anon, authenticated;
grant execute on function public.read_website_conversion(bigint, bigint) to service_role;

-- ── Desktop: activation ──────────────────────────────────────────────────────────────────
-- Only installs that send activation events (a `platform` event every launch) are counted, so
-- installs on older versions do not look as if they stopped at every new step.
create or replace function public.read_activation_summary(p_now bigint, p_days integer)
returns jsonb language sql stable security definer set search_path = '' as $act$
with
k as (select 86400000::bigint as d),
cohort as (
  select u.uid, u.first, u.counts, u.last_seen_at,
         (u.first ->> 'first_launch')::bigint as launched_at
    from public.retention_users u, k
   where u.first ? 'first_launch' and u.first ? 'platform'
     and (u.first ->> 'first_launch')::bigint >= p_now - p_days * k.d
),
-- Accounts seen in the window on a version that sends activation events, new or not.
active as (
  select u.uid, u.counts from public.retention_users u, k
   where u.first ? 'platform' and u.last_seen_at >= p_now - p_days * k.d
),
coded as (
  select c.uid, split_part(e.key, ':', 1) as name, substr(e.key, length(split_part(e.key, ':', 1)) + 2) as code
    from cohort c, jsonb_each_text(c.counts) e
   where position(':' in e.key) > 0 and e.value::bigint > 0
),
funnel as (
  select s.step, s.ord, (select count(*) from cohort c where c.first ? s.step) as users
    from unnest(array['first_launch', 'signed_in', 'project_opened', 'ai_message', 'ai_turn_ok', 'edit_applied'])
         with ordinality as s(step, ord)
  union all
  select 'returned_day1', 7, (select count(*) from cohort c, k where c.last_seen_at / k.d - c.launched_at / k.d >= 1)
  union all
  select 'returned_day7', 8, (select count(*) from cohort c, k where c.last_seen_at / k.d - c.launched_at / k.d >= 7)
),
time_to as (
  select s.step, s.ord, count(t.ms) as users,
         percentile_disc(0.5) within group (order by t.ms) as median_ms,
         percentile_disc(0.75) within group (order by t.ms) as p75_ms
    from unnest(array['signed_in', 'model_connected', 'project_opened', 'ai_message', 'ai_turn_ok', 'agent_run', 'edit_applied', 'preview_opened'])
         with ordinality as s(step, ord)
    left join lateral (
      select greatest(0, (c.first ->> s.step)::bigint - c.launched_at) as ms from cohort c where c.first ? s.step
    ) t on true
   group by s.step, s.ord
),
by_code as (
  select name, code, count(distinct uid) as users from coded
   where name in ('platform', 'model_connected', 'connect_failed', 'agent_run')
   group by name, code
),
features as (
  select substr(e.key, length('feature_used:') + 1) as feature, count(distinct a.uid) as users
    from active a, jsonb_each_text(a.counts) e
   where starts_with(e.key, 'feature_used:') and e.value::bigint > 0
   group by 1
   order by 2 desc, 1
   limit 40
),
-- A week later: new installs old enough to tell, and whether they were still around.
week as (
  select c.uid, c.counts, (c.last_seen_at / k.d - c.launched_at / k.d >= 7) as retained
    from cohort c, k where c.launched_at <= p_now - 7 * k.d
),
feature_rates as (
  select f.feature, f.users,
    count(w.uid) filter (where coalesce((w.counts ->> ('feature_used:' || f.feature))::bigint, 0) > 0) as a_eligible,
    count(w.uid) filter (where coalesce((w.counts ->> ('feature_used:' || f.feature))::bigint, 0) > 0 and w.retained) as a_retained,
    count(w.uid) filter (where coalesce((w.counts ->> ('feature_used:' || f.feature))::bigint, 0) = 0) as o_eligible,
    count(w.uid) filter (where coalesce((w.counts ->> ('feature_used:' || f.feature))::bigint, 0) = 0 and w.retained) as o_retained
    from features f left join week w on true
   group by f.feature, f.users
),
furthest as (
  select c.uid, public.retention_furthest_step(c.first) as step, (p_now - c.last_seen_at >= 3 * k.d) as silent
    from cohort c, k
),
friction as (
  select f.step, x.name || ':' || x.code as key, count(distinct x.uid) as users
    from furthest f join coded x using (uid)
   where x.name in ('turn_failed', 'cli_failed', 'limit_reached', 'no_api_key', 'sign_in_failed', 'crash',
                    'renderer_gone', 'update_failed', 'connect_failed')
   group by f.step, x.name, x.code
),
stuck as (
  select f.step, count(*) as users, count(*) filter (where f.silent) as silent,
    coalesce((select jsonb_agg(jsonb_build_object('key', t.key, 'users', t.users) order by t.users desc, t.key collate "C")
                from (select r.key, r.users from friction r where r.step is not distinct from f.step
                       order by r.users desc, r.key collate "C" limit 3) t), '[]'::jsonb) as top
    from furthest f group by f.step
)
select jsonb_build_object(
  'builtAt', p_now,
  'days', p_days,
  'installs', (select count(*) from cohort),
  'activeUsers', (select count(*) from active),
  'platforms', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'users', users) order by users desc, code) from by_code where name = 'platform'), '[]'::jsonb),
  'funnel', (select jsonb_agg(jsonb_build_object('step', step, 'users', users) order by ord) from funnel),
  'timeTo', (select jsonb_agg(jsonb_build_object('step', step, 'users', users, 'medianMs', median_ms, 'p75Ms', p75_ms) order by ord) from time_to),
  'connected', jsonb_build_object(
    'users', (select count(*) from cohort where first ? 'model_connected'),
    'byCode', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'users', users) order by users desc, code) from by_code where name = 'model_connected'), '[]'::jsonb),
    'failed', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'users', users) order by users desc, code) from by_code where name = 'connect_failed'), '[]'::jsonb)),
  'agents', coalesce((select jsonb_agg(jsonb_build_object('code', code, 'users', users) order by users desc, code) from by_code where name = 'agent_run'), '[]'::jsonb),
  'features', coalesce((select jsonb_agg(jsonb_build_object('feature', feature, 'users', users,
      'adopters', jsonb_build_object('eligible', a_eligible, 'retained', a_retained),
      'others', jsonb_build_object('eligible', o_eligible, 'retained', o_retained)) order by users desc, feature) from feature_rates), '[]'::jsonb),
  'stuck', coalesce((select jsonb_agg(jsonb_build_object('step', step, 'users', users, 'silent', silent, 'friction', top) order by users desc, step) from stuck), '[]'::jsonb)
);
$act$;

revoke all on function public.read_activation_summary(bigint, integer) from public, anon, authenticated;
grant execute on function public.read_activation_summary(bigint, integer) to service_role;

-- ── Home page: which button leads ────────────────────────────────────────────────────────
-- 'browser' is the live page: "Open ADCode in browser" first. The site reads this row every
-- minute and falls back to 'browser' when it cannot.
create table if not exists public.site_home_settings (
  id         smallint primary key default 1 check (id = 1),
  hero_lead  text     not null default 'browser' check (hero_lead in ('browser', 'desktop')),
  updated_at bigint,
  updated_by text
);
insert into public.site_home_settings (id) values (1) on conflict (id) do nothing;
alter table public.site_home_settings enable row level security;
alter table public.site_home_settings force row level security;
revoke all on public.site_home_settings from anon, authenticated;
grant select, insert, update on public.site_home_settings to service_role;
