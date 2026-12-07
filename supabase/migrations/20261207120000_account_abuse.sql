-- Abuse guard (services/api/src/abuse.ts, 2026-12-07): flags for accounts that look farmed,
-- temporary or lasting bans, and email-domain blocks, all decided on the server.
--
-- Written after one person made many accounts on one custom email domain to farm free AI and
-- promos. Earlier guards (earning_reviews, ad_traffic_signals) watch ad earnings only; nothing
-- looked at sign-ups, and the only ban was the permanent users.status switch.
--
--   abuse_settings          one row: the automatic ban switch (off by default) and thresholds.
--   account_bans            one row per banned account: until when (null = until lifted), why,
--                           and who. Its own table, so no stale write of the users row can undo
--                           a ban, and a ban ends on its own the moment `until` passes.
--   blocked_email_domains   domains whose accounts are refused, new ones included (and their
--                           subdomains). Public mailbox providers cannot be blocked.
--   account_connections     a keyed hash of the connection an account verified or used free AI
--                           from (never an address), kept 30 days, for "many accounts, one network".
--   abuse_flags             one row per account and kind: a reason, evidence counts, first and
--                           last time. Domains and connection hashes only, never an address.
--   abuse_actions           the audit log: every ban, unban, block, expiry and automatic ban.
--
-- Server-only, like every money table: RLS on and forced, no policy, service_role only. The
-- service treats "no table" as "nobody is banned" and records nothing, so it can ship first;
-- the bans only start once this has run.
begin;

/* ── Tables ─────────────────────────────────────────────────────────────────────────────── */

create table if not exists public.abuse_settings (
  id smallint primary key default 1 check (id = 1),
  auto_ban boolean not null default false,
  auto_ban_hours integer not null default 72 check (auto_ban_hours between 1 and 8760),
  domain_signups_24h integer not null default 5 check (domain_signups_24h between 2 and 1000),
  connection_accounts_24h integer not null default 5 check (connection_accounts_24h between 2 and 1000),
  fast_start_minutes integer not null default 10 check (fast_start_minutes between 1 and 1440),
  verify_sends_per_hour integer not null default 10 check (verify_sends_per_hour between 1 and 1000),
  new_accounts_per_connection integer not null default 5 check (new_accounts_per_connection between 1 and 1000),
  updated_at bigint,
  updated_by text,
  last_scan_at bigint,
  last_scan jsonb
);
insert into public.abuse_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.account_bans (
  uid text primary key references public.users(uid) on delete cascade,
  until bigint,
  reason text not null check (length(reason) between 1 and 300),
  source text not null check (source in ('admin', 'domain', 'auto')),
  domain text check (domain is null or length(domain) <= 253),
  banned_by text not null check (length(banned_by) between 1 and 128),
  banned_at bigint not null,
  check (until is null or until > banned_at)
);
create index if not exists account_bans_domain on public.account_bans (domain) where domain is not null;
create index if not exists account_bans_until on public.account_bans (until) where until is not null;

create table if not exists public.blocked_email_domains (
  domain text primary key check (length(domain) <= 253 and domain ~ '^[a-z0-9.-]+\.[a-z0-9-]{2,}$'),
  until bigint,
  reason text not null check (length(reason) between 1 and 300),
  blocked_by text not null check (length(blocked_by) between 1 and 128),
  blocked_at bigint not null,
  check (until is null or until > blocked_at)
);

create table if not exists public.account_connections (
  uid text not null references public.users(uid) on delete cascade,
  connection text not null check (connection ~ '^[0-9a-f]{32}$'),
  first_at bigint not null,
  last_at bigint not null,
  primary key (uid, connection)
);
create index if not exists account_connections_connection on public.account_connections (connection, first_at);
create index if not exists account_connections_last on public.account_connections (last_at);

create table if not exists public.abuse_flags (
  uid text not null references public.users(uid) on delete cascade,
  kind text not null check (kind in ('domain-burst', 'connection-burst', 'fast-start', 'earning-review', 'ad-traffic', 'disposable-email', 'verify-burst')),
  reason text not null check (length(reason) between 1 and 300),
  domain text check (domain is null or length(domain) <= 253),
  connection text check (connection is null or connection ~ '^[0-9a-f]{32}$'),
  evidence jsonb not null default '{}'::jsonb,
  first_at bigint not null,
  last_at bigint not null,
  status text not null default 'open' check (status in ('open', 'dismissed')),
  primary key (uid, kind)
);
create index if not exists abuse_flags_open on public.abuse_flags (status, last_at desc);
create index if not exists abuse_flags_domain on public.abuse_flags (domain) where domain is not null;

create table if not exists public.abuse_actions (
  id bigint generated always as identity primary key,
  at bigint not null,
  actor text not null check (length(actor) between 1 and 128),
  action text not null check (action in ('ban', 'unban', 'block-domain', 'unblock-domain', 'dismiss', 'auto-ban', 'expire', 'expire-domain', 'settings')),
  subject_uid text,
  subject_domain text,
  reason text check (reason is null or length(reason) <= 300),
  until bigint,
  affected integer not null default 0
);
create index if not exists abuse_actions_at on public.abuse_actions (at desc);
create index if not exists abuse_actions_subject on public.abuse_actions (subject_uid, at desc) where subject_uid is not null;

alter table public.abuse_settings enable row level security;
alter table public.abuse_settings force row level security;
alter table public.account_bans enable row level security;
alter table public.account_bans force row level security;
alter table public.blocked_email_domains enable row level security;
alter table public.blocked_email_domains force row level security;
alter table public.account_connections enable row level security;
alter table public.account_connections force row level security;
alter table public.abuse_flags enable row level security;
alter table public.abuse_flags force row level security;
alter table public.abuse_actions enable row level security;
alter table public.abuse_actions force row level security;
revoke all on public.abuse_settings, public.account_bans, public.blocked_email_domains,
  public.account_connections, public.abuse_flags, public.abuse_actions from public, anon, authenticated;
grant select, insert, update, delete on public.abuse_settings, public.account_bans, public.blocked_email_domains,
  public.account_connections, public.abuse_flags, public.abuse_actions to service_role;

/* ── Helpers ────────────────────────────────────────────────────────────────────────────── */

-- Public mailbox providers: anybody can have one, so neither a domain block nor a domain burst
-- applies to them. The same list as earningReview.ts PUBLIC_MAILBOX and PUBLIC_REGIONAL;
-- services/api/test/abuse.test.ts fails when the two drift.
create or replace function public.abuse_public_domain(p_domain text) returns boolean
language sql immutable set search_path = '' as $$
  select lower(coalesce(p_domain, '')) = any (array[
    'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com',
    'passport.com', 'yahoo.com', 'ymail.com', 'rocketmail.com', 'icloud.com', 'me.com', 'mac.com',
    'aol.com', 'aim.com', 'proton.me', 'protonmail.com', 'protonmail.ch', 'pm.me', 'gmx.com',
    'gmx.net', 'gmx.de', 'web.de', 'mail.com', 'email.com', 'usa.com', 'yandex.com', 'yandex.ru',
    'ya.ru', 'mail.ru', 'bk.ru', 'list.ru', 'inbox.ru', 'internet.ru', 'rambler.ru', 'ukr.net',
    'i.ua', 'zoho.com', 'zohomail.com', 'zohomail.in', 'qq.com', 'foxmail.com', '163.com',
    '126.com', 'yeah.net', 'sina.com', 'sina.cn', 'sohu.com', 'aliyun.com', '139.com', 'naver.com',
    'daum.net', 'hanmail.net', 'kakao.com', 'rediffmail.com', 'libero.it', 'virgilio.it',
    'tiscali.it', 'alice.it', 'orange.fr', 'wanadoo.fr', 'free.fr', 'laposte.net', 'sfr.fr',
    't-online.de', 'freenet.de', 'seznam.cz', 'wp.pl', 'o2.pl', 'interia.pl', 'onet.pl', 'op.pl',
    'tutanota.com', 'tutanota.de', 'tuta.io', 'tuta.com', 'tutamail.com', 'fastmail.com',
    'fastmail.fm', 'hey.com', 'hushmail.com', 'mailfence.com', 'posteo.de', 'posteo.net',
    'mailbox.org', 'runbox.com', 'duck.com', 'comcast.net', 'verizon.net', 'att.net',
    'sbcglobal.net', 'bellsouth.net', 'charter.net', 'cox.net', 'earthlink.net', 'optonline.net',
    'btinternet.com', 'sky.com', 'talktalk.net', 'virginmedia.com', 'ntlworld.com', 'shaw.ca',
    'rogers.com', 'sympatico.ca', 'bigpond.com', 'optusnet.com.au', 'telstra.com', 'xtra.co.nz',
    'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br'
  ]) or lower(coalesce(p_domain, '')) ~ '^(?:hotmail|outlook|live|msn|yahoo|ymail|gmx|yandex|aol|icloud)\.(?:[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$'
$$;

-- Whether a domain is `p_block` or one of its subdomains (rotating subdomains is the obvious next move).
create or replace function public.abuse_domain_under(p_domain text, p_block text) returns boolean
language sql immutable set search_path = '' as $$
  select p_domain is not null and p_block is not null
     and (lower(p_domain) = lower(p_block) or right(lower(p_domain), length(p_block) + 1) = '.' || lower(p_block))
$$;

-- Whether an account belongs to an administrator: never banned, flagged into a ban, or blocked.
create or replace function public.abuse_admin_account(p_uid text) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.users u join public.admins a on a.email = lower(u.email)
     where u.uid = p_uid and u.email is not null
  )
$$;

/* ── The gate: read on every signed-in request, in parallel with the user row ───────────── */

-- Whether this account may use ADCode right now: its own ban, or its email domain's block.
-- Expiry is decided here, at read time, so a ban ends the moment `until` passes.
create or replace function public.account_standing(p_uid text, p_domain text, p_now bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ban', (select jsonb_build_object('until', b.until, 'reason', b.reason, 'source', b.source)
              from public.account_bans b
             where b.uid = p_uid and (b.until is null or b.until > p_now)),
    'domain', (select jsonb_build_object('domain', d.domain, 'until', d.until, 'reason', d.reason)
                 from public.blocked_email_domains d
                where public.abuse_domain_under(p_domain, d.domain) and (d.until is null or d.until > p_now)
                order by d.until desc nulls first
                limit 1)
  )
$$;

/* ── Signals written by the service ─────────────────────────────────────────────────────── */

-- Notes the connection an account came from; answers how many accounts were first seen on it
-- in the last day, this one included.
create or replace function public.abuse_note_connection(p_uid text, p_connection text, p_now bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  insert into public.account_connections (uid, connection, first_at, last_at)
  select p_uid, p_connection, p_now, p_now
   where exists (select 1 from public.users where uid = p_uid)
  on conflict (uid, connection) do update set last_at = greatest(public.account_connections.last_at, excluded.last_at);
  select count(*) into v_count from public.account_connections
   where connection = p_connection and first_at > p_now - 86400000;
  return v_count;
end $$;

-- One flag per account and kind. A dismissed flag stays dismissed; its evidence still updates.
create or replace function public.abuse_flag(p_uid text, p_kind text, p_reason text, p_domain text, p_connection text, p_evidence jsonb, p_now bigint)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.abuse_flags (uid, kind, reason, domain, connection, evidence, first_at, last_at)
  select p_uid, p_kind, left(p_reason, 300), p_domain, p_connection, coalesce(p_evidence, '{}'::jsonb), p_now, p_now
   where exists (select 1 from public.users where uid = p_uid)
  on conflict (uid, kind) do update set
    reason = excluded.reason,
    domain = coalesce(excluded.domain, public.abuse_flags.domain),
    connection = coalesce(excluded.connection, public.abuse_flags.connection),
    evidence = excluded.evidence,
    last_at = greatest(public.abuse_flags.last_at, excluded.last_at);
end $$;

/* ── Administrator actions ──────────────────────────────────────────────────────────────── */

-- Bans accounts until `p_until` (null: until lifted). Skips administrators, the actor, deleted
-- accounts and unknown ids. An automatic ban never shortens or replaces one already there.
-- One audit row per account banned; answers how many.
create or replace function public.abuse_ban(p_uids text[], p_until bigint, p_reason text, p_source text, p_domain text, p_actor text, p_now bigint)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_uid text; v_count integer := 0; v_rows integer; v_done boolean;
begin
  if p_source not in ('admin', 'domain', 'auto') then raise exception 'abuse_ban: bad source %', p_source; end if;
  if p_until is not null and p_until <= p_now then raise exception 'abuse_ban: until is in the past'; end if;
  for v_uid in select distinct x from unnest(coalesce(p_uids, '{}'::text[])) as x loop
    continue when v_uid = p_actor;
    continue when not exists (select 1 from public.users where uid = v_uid and status <> 'deleted');
    continue when public.abuse_admin_account(v_uid);
    if p_source = 'auto' then
      insert into public.account_bans (uid, until, reason, source, domain, banned_by, banned_at)
      values (v_uid, p_until, left(p_reason, 300), p_source, p_domain, p_actor, p_now)
      on conflict (uid) do nothing;
      get diagnostics v_rows = row_count;
      v_done := v_rows > 0;
    else
      insert into public.account_bans (uid, until, reason, source, domain, banned_by, banned_at)
      values (v_uid, p_until, left(p_reason, 300), p_source, p_domain, p_actor, p_now)
      on conflict (uid) do update set until = excluded.until, reason = excluded.reason, source = excluded.source,
        domain = excluded.domain, banned_by = excluded.banned_by, banned_at = excluded.banned_at;
      v_done := true;
    end if;
    if v_done then
      insert into public.abuse_actions (at, actor, action, subject_uid, subject_domain, reason, until, affected)
      values (p_now, p_actor, case when p_source = 'auto' then 'auto-ban' else 'ban' end, v_uid, p_domain, left(p_reason, 300), p_until, 1);
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

-- Lifts an account's ban and dismisses its open flags, so an automatic ban does not come back.
create or replace function public.abuse_unban(p_uid text, p_actor text, p_now bigint) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_found boolean;
begin
  delete from public.account_bans where uid = p_uid;
  v_found := found;
  update public.abuse_flags set status = 'dismissed' where uid = p_uid and status = 'open';
  if v_found then
    insert into public.abuse_actions (at, actor, action, subject_uid) values (p_now, p_actor, 'unban', p_uid);
  end if;
  return v_found;
end $$;

-- Blocks an email domain (and its subdomains) until `p_until`, and with `p_ban_accounts` bans
-- every account already on it. Refuses public mailbox providers and an administrator's domain.
create or replace function public.abuse_block_domain(p_domain text, p_until bigint, p_reason text, p_actor text, p_now bigint, p_ban_accounts boolean)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_domain text := lower(trim(p_domain)); v_uids text[]; v_banned integer := 0;
begin
  if public.abuse_public_domain(v_domain) then raise exception 'abuse_block_domain: public-domain'; end if;
  if exists (select 1 from public.admins a where public.abuse_domain_under(public.email_domain(a.email), v_domain)) then
    raise exception 'abuse_block_domain: admin-domain';
  end if;
  insert into public.blocked_email_domains (domain, until, reason, blocked_by, blocked_at)
  values (v_domain, p_until, left(p_reason, 300), p_actor, p_now)
  on conflict (domain) do update set until = excluded.until, reason = excluded.reason, blocked_by = excluded.blocked_by, blocked_at = excluded.blocked_at;
  if p_ban_accounts then
    select coalesce(array_agg(uid), '{}') into v_uids from public.users
     where email is not null and status <> 'deleted' and public.abuse_domain_under(public.email_domain(email), v_domain);
    v_banned := public.abuse_ban(v_uids, p_until, p_reason, 'domain', v_domain, p_actor, p_now);
  end if;
  insert into public.abuse_actions (at, actor, action, subject_domain, reason, until, affected)
  values (p_now, p_actor, 'block-domain', v_domain, left(p_reason, 300), p_until, v_banned);
  return v_banned;
end $$;

-- Unblocks a domain; with `p_lift_bans`, also lifts the bans its block placed. Answers how many.
create or replace function public.abuse_unblock_domain(p_domain text, p_actor text, p_now bigint, p_lift_bans boolean)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_domain text := lower(trim(p_domain)); v_lifted integer := 0;
begin
  delete from public.blocked_email_domains where domain = v_domain;
  if p_lift_bans then
    with gone as (delete from public.account_bans where source = 'domain' and domain = v_domain returning uid)
    select count(*) into v_lifted from gone;
  end if;
  insert into public.abuse_actions (at, actor, action, subject_domain, affected)
  values (p_now, p_actor, 'unblock-domain', v_domain, v_lifted);
  return v_lifted;
end $$;

-- Marks an account's open flags as looked at and fine. Answers how many.
create or replace function public.abuse_dismiss(p_uid text, p_actor text, p_now bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_count integer;
begin
  update public.abuse_flags set status = 'dismissed' where uid = p_uid and status = 'open';
  get diagnostics v_count = row_count;
  if v_count > 0 then
    insert into public.abuse_actions (at, actor, action, subject_uid, affected) values (p_now, p_actor, 'dismiss', p_uid, v_count);
  end if;
  return v_count;
end $$;

create or replace function public.abuse_put_settings(p_settings jsonb, p_actor text, p_now bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.abuse_settings set
    auto_ban = (p_settings ->> 'autoBan')::boolean,
    auto_ban_hours = (p_settings ->> 'autoBanHours')::integer,
    domain_signups_24h = (p_settings ->> 'domainSignups24h')::integer,
    connection_accounts_24h = (p_settings ->> 'connectionAccounts24h')::integer,
    fast_start_minutes = (p_settings ->> 'fastStartMinutes')::integer,
    verify_sends_per_hour = (p_settings ->> 'verifySendsPerHour')::integer,
    new_accounts_per_connection = (p_settings ->> 'newAccountsPerConnection')::integer,
    updated_at = p_now, updated_by = p_actor
  where id = 1;
  insert into public.abuse_actions (at, actor, action, reason)
  values (p_now, p_actor, 'settings', case when (p_settings ->> 'autoBan')::boolean then 'Automatic bans on' else 'Automatic bans off' end);
end $$;

/* ── The scan: every ten minutes, and from Admin > Abuse > Scan now ─────────────────────── */

create or replace function public.abuse_scan(p_now bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.abuse_settings;
  v_expired integer := 0; v_domains_expired integer := 0; v_flagged integer := 0; v_n integer; v_auto integer := 0;
  v_day constant bigint := 86400000;
  v_uids text[];
  v_result jsonb;
begin
  select * into s from public.abuse_settings where id = 1;
  if not found then insert into public.abuse_settings (id) values (1) returning * into s; end if;

  -- Bans and blocks whose time is up. They stopped applying at `until` already; this tidies
  -- them away and writes the expiry into the audit log.
  with gone as (delete from public.account_bans where until is not null and until <= p_now returning uid, until)
  insert into public.abuse_actions (at, actor, action, subject_uid, until, affected)
  select p_now, 'system', 'expire', uid, until, 1 from gone;
  get diagnostics v_expired = row_count;
  with gone as (delete from public.blocked_email_domains where until is not null and until <= p_now returning domain, until)
  insert into public.abuse_actions (at, actor, action, subject_domain, until)
  select p_now, 'system', 'expire-domain', domain, until from gone;
  get diagnostics v_domains_expired = row_count;

  -- Many sign-ups on one custom domain in a day. "Signed up" is when the account was made or
  -- when an anonymous one was linked to an email, whichever is later.
  with recent as (
    select u.uid, public.email_domain(u.email) as domain, greatest(u.created_at, coalesce(u.linked_at, 0)) as at, u.email_verified
      from public.users u
     where u.email is not null and u.status <> 'deleted'
       and (u.created_at > p_now - 7 * v_day or u.linked_at > p_now - 7 * v_day)
  ), hot as (
    select domain, count(*) filter (where at > p_now - v_day) as day1, count(*) as day7, count(*) filter (where email_verified) as verified7
      from recent
     where domain is not null and not public.abuse_public_domain(domain)
     group by domain
    having count(*) filter (where at > p_now - v_day) >= s.domain_signups_24h
  )
  insert into public.abuse_flags as f (uid, kind, reason, domain, evidence, first_at, last_at)
  select r.uid, 'domain-burst',
         h.day1 || ' accounts signed up on this email domain in a day',
         h.domain, jsonb_build_object('accounts24h', h.day1, 'accounts7d', h.day7, 'verified7d', h.verified7), p_now, p_now
    from recent r join hot h on h.domain = r.domain
   where not public.abuse_admin_account(r.uid)
  on conflict (uid, kind) do update set reason = excluded.reason, domain = excluded.domain, evidence = excluded.evidence, last_at = p_now;
  get diagnostics v_n = row_count; v_flagged := v_flagged + v_n;

  -- Many accounts first seen on one connection in a day.
  with hot as (
    select connection, count(*) as day1
      from public.account_connections
     where first_at > p_now - v_day
     group by connection
    having count(*) >= s.connection_accounts_24h
  )
  insert into public.abuse_flags as f (uid, kind, reason, connection, evidence, first_at, last_at)
  select distinct on (c.uid) c.uid, 'connection-burst',
         h.day1 || ' accounts first seen on one network connection in a day',
         h.connection, jsonb_build_object('accounts24h', h.day1), p_now, p_now
    from public.account_connections c join hot h on h.connection = c.connection
   where c.first_at > p_now - v_day and not public.abuse_admin_account(c.uid)
   order by c.uid, h.day1 desc
  on conflict (uid, kind) do update set reason = excluded.reason, connection = excluded.connection, evidence = excluded.evidence, last_at = p_now;
  get diagnostics v_n = row_count; v_flagged := v_flagged + v_n;

  -- Free AI or a promotion used within minutes of signing up, in the last day. A weak signal
  -- alone (keen people do this too), so it is shown, never banned for on its own.
  if to_regclass('public.ai_model_requests') is not null then
    with fresh as (
      select u.uid, public.email_domain(u.email) as domain, greatest(u.created_at, coalesce(u.linked_at, 0)) as at
        from public.users u
       where u.status <> 'deleted' and (u.created_at > p_now - v_day or u.linked_at > p_now - v_day)
    ), used as (
      select f.uid, f.domain, min(r.started_at) - f.at as ms, count(*) as requests
        from fresh f join public.ai_model_requests r on r.uid = f.uid
       where r.started_at > p_now - v_day - s.fast_start_minutes * 60000::bigint
         and r.started_at between f.at and f.at + s.fast_start_minutes * 60000::bigint
         and r.source <> 'admin-test'
       group by f.uid, f.domain, f.at
    )
    insert into public.abuse_flags as fl (uid, kind, reason, domain, evidence, first_at, last_at)
    select uid, 'fast-start', 'Used free AI ' || greatest(0, ms / 60000) || ' min after signing up',
           domain, jsonb_build_object('minutesToFirstUse', greatest(0, ms / 60000), 'requestsInWindow', requests), p_now, p_now
      from used
     where not public.abuse_admin_account(uid)
    on conflict (uid, kind) do update set reason = excluded.reason, evidence = excluded.evidence, last_at = p_now;
    get diagnostics v_n = row_count; v_flagged := v_flagged + v_n;
  end if;
  if to_regclass('public.model_promo_claims') is not null then
    insert into public.abuse_flags as fl (uid, kind, reason, domain, evidence, first_at, last_at)
    select u.uid, 'fast-start', 'Claimed a free model promotion ' || greatest(0, (min(p.created_at) - greatest(u.created_at, coalesce(u.linked_at, 0))) / 60000) || ' min after signing up',
           public.email_domain(u.email),
           jsonb_build_object('minutesToPromo', greatest(0, (min(p.created_at) - greatest(u.created_at, coalesce(u.linked_at, 0))) / 60000)), p_now, p_now
      from public.users u join public.model_promo_claims p on p.uid = u.uid
     where u.status <> 'deleted' and (u.created_at > p_now - v_day or u.linked_at > p_now - v_day)
       and p.created_at <= greatest(u.created_at, coalesce(u.linked_at, 0)) + s.fast_start_minutes * 60000::bigint
       and not public.abuse_admin_account(u.uid)
     group by u.uid, u.email, u.created_at, u.linked_at
    on conflict (uid, kind) do update set reason = excluded.reason, evidence = fl.evidence || excluded.evidence, last_at = p_now;
    get diagnostics v_n = row_count; v_flagged := v_flagged + v_n;
  end if;

  -- What the earnings review already holds (earningReview.ts), so it shows in one place.
  if to_regclass('public.earning_reviews') is not null then
    insert into public.abuse_flags as fl (uid, kind, reason, domain, evidence, first_at, last_at)
    select e.uid, 'earning-review', left('Held in the earnings review: ' || array_to_string(e.reasons, ', '), 300),
           e.domain, jsonb_build_object('reasons', cardinality(e.reasons)), e.flagged_at, p_now
      from public.earning_reviews e
     where e.status in ('review', 'blocked') and e.flagged_at > p_now - 7 * v_day
    on conflict (uid, kind) do update set reason = excluded.reason, evidence = excluded.evidence, last_at = p_now;
    get diagnostics v_n = row_count; v_flagged := v_flagged + v_n;
  end if;

  -- What the card traffic rules saw (adTraffic.ts): five or more signals in a week.
  if to_regclass('public.ad_traffic_signals') is not null then
    insert into public.abuse_flags as fl (uid, kind, reason, evidence, first_at, last_at)
    select t.uid, 'ad-traffic', count(*) || ' suspicious card claims in a week',
           jsonb_build_object('signals7d', count(*), 'enforced7d', count(*) filter (where t.enforced), 'kinds', count(distinct t.signal)), min(t.at), p_now
      from public.ad_traffic_signals t
     where t.at > p_now - 7 * v_day and exists (select 1 from public.users u where u.uid = t.uid)
     group by t.uid
    having count(*) >= 5
    on conflict (uid, kind) do update set reason = excluded.reason, evidence = excluded.evidence, last_at = p_now;
    get diagnostics v_n = row_count; v_flagged := v_flagged + v_n;
  end if;

  -- Automatic bans, only when the administrator turned them on: accounts with an open
  -- sign-up burst flag (domain, connection or verification) seen in the last day, not already
  -- banned, and not unbanned by an administrator in the last 30 days.
  if s.auto_ban then
    select coalesce(array_agg(distinct f.uid), '{}') into v_uids
      from public.abuse_flags f
     where f.status = 'open' and f.kind in ('domain-burst', 'connection-burst', 'verify-burst') and f.last_at > p_now - v_day
       and not exists (select 1 from public.account_bans b where b.uid = f.uid)
       and not exists (select 1 from public.abuse_actions a where a.subject_uid = f.uid and a.action = 'unban' and a.at > p_now - 30 * v_day);
    if cardinality(v_uids) > 0 then
      v_auto := public.abuse_ban(v_uids, p_now + s.auto_ban_hours * 3600000::bigint,
        'Automatic: many new accounts on one email domain or network', 'auto', null, 'system', p_now);
    end if;
  end if;

  -- Kept 30 days (connections) and 90 days (flags not seen since); the audit log stays.
  delete from public.account_connections where last_at < p_now - 30 * v_day;
  delete from public.abuse_flags where last_at < p_now - 90 * v_day;

  v_result := jsonb_build_object('expired', v_expired, 'domainsExpired', v_domains_expired, 'flagged', v_flagged, 'autoBanned', v_auto, 'at', p_now);
  update public.abuse_settings set last_scan_at = p_now, last_scan = v_result where id = 1;
  return v_result;
end $$;

/* ── What Admin > Abuse shows, in one read ──────────────────────────────────────────────── */

create or replace function public.abuse_overview(p_now bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  with flags as (
    select f.uid, f.kind, f.reason, coalesce(f.domain, public.email_domain(u.email)) as domain, f.connection, f.evidence,
           f.first_at, f.last_at, u.email, greatest(u.created_at, coalesce(u.linked_at, 0)) as signed_up_at, u.email_verified,
           exists (select 1 from public.account_bans b where b.uid = f.uid and (b.until is null or b.until > p_now)) as banned
      from public.abuse_flags f join public.users u on u.uid = f.uid
     where f.status = 'open' and f.last_at > p_now - 7 * 86400000
     order by f.last_at desc
     limit 1000
  )
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from public.abuse_settings s where s.id = 1),
    'flags', coalesce((select jsonb_agg(jsonb_build_object(
        'uid', uid, 'kind', kind, 'reason', reason, 'domain', domain, 'connection', connection, 'evidence', evidence,
        'firstAt', first_at, 'lastAt', last_at, 'email', email, 'signedUpAt', signed_up_at, 'verified', email_verified, 'banned', banned))
      from flags), '[]'::jsonb),
    'byDomain', coalesce((select jsonb_agg(g order by g.accounts desc) from (
        select domain, count(distinct uid) as accounts, count(distinct uid) filter (where banned) as banned,
               array_agg(distinct kind) as kinds, max(last_at) as "lastAt",
               exists (select 1 from public.blocked_email_domains d where public.abuse_domain_under(flags.domain, d.domain) and (d.until is null or d.until > p_now)) as blocked,
               public.abuse_public_domain(domain) as "publicMailbox"
          from flags where domain is not null group by domain) g), '[]'::jsonb),
    'byConnection', coalesce((select jsonb_agg(g order by g.accounts desc) from (
        select connection, count(distinct uid) as accounts, count(distinct uid) filter (where banned) as banned,
               count(distinct domain) as domains, array_agg(distinct kind) as kinds, max(last_at) as "lastAt"
          from flags where connection is not null group by connection) g), '[]'::jsonb),
    'bans', coalesce((select jsonb_agg(jsonb_build_object(
        'uid', b.uid, 'email', u.email, 'until', b.until, 'reason', b.reason, 'source', b.source, 'domain', b.domain,
        'bannedBy', b.banned_by, 'bannedByEmail', (select a.email from public.users a where a.uid = b.banned_by), 'bannedAt', b.banned_at)
        order by b.banned_at desc)
      from public.account_bans b join public.users u on u.uid = b.uid
     where b.until is null or b.until > p_now), '[]'::jsonb),
    'domains', coalesce((select jsonb_agg(jsonb_build_object(
        'domain', d.domain, 'until', d.until, 'reason', d.reason, 'blockedBy', d.blocked_by,
        'blockedByEmail', (select a.email from public.users a where a.uid = d.blocked_by), 'blockedAt', d.blocked_at,
        'accounts', (select count(*) from public.users u where u.email is not null and public.abuse_domain_under(public.email_domain(u.email), d.domain)))
        order by d.blocked_at desc)
      from public.blocked_email_domains d where d.until is null or d.until > p_now), '[]'::jsonb),
    'actions', coalesce((select jsonb_agg(x order by x.at desc) from (
        select a.id, a.at, a.actor, (select u.email from public.users u where u.uid = a.actor) as "actorEmail", a.action,
               a.subject_uid as "subjectUid", (select u.email from public.users u where u.uid = a.subject_uid) as "subjectEmail",
               a.subject_domain as "subjectDomain", a.reason, a.until, a.affected
          from public.abuse_actions a order by a.at desc, a.id desc limit 200) x), '[]'::jsonb),
    'countedAt', p_now
  )
$$;

/* ── A deleted account keeps no trail here (accountDeletion.ts makes a tombstone, not a delete) ── */

create or replace function public.abuse_forget_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.account_connections where uid = new.uid;
  delete from public.abuse_flags where uid = new.uid;
  delete from public.account_bans where uid = new.uid;
  return new;
end $$;
drop trigger if exists abuse_forget_deleted on public.users;
create trigger abuse_forget_deleted after update of status on public.users
  for each row when (new.status = 'deleted' and old.status is distinct from 'deleted')
  execute function public.abuse_forget_deleted();

revoke all on function
  public.abuse_public_domain(text), public.abuse_domain_under(text, text), public.abuse_admin_account(text),
  public.account_standing(text, text, bigint), public.abuse_note_connection(text, text, bigint),
  public.abuse_flag(text, text, text, text, text, jsonb, bigint),
  public.abuse_ban(text[], bigint, text, text, text, text, bigint), public.abuse_unban(text, text, bigint),
  public.abuse_block_domain(text, bigint, text, text, bigint, boolean), public.abuse_unblock_domain(text, text, bigint, boolean),
  public.abuse_dismiss(text, text, bigint), public.abuse_put_settings(jsonb, text, bigint),
  public.abuse_scan(bigint), public.abuse_overview(bigint), public.abuse_forget_deleted()
  from public, anon, authenticated;
grant execute on function
  public.abuse_public_domain(text), public.abuse_domain_under(text, text), public.abuse_admin_account(text),
  public.account_standing(text, text, bigint), public.abuse_note_connection(text, text, bigint),
  public.abuse_flag(text, text, text, text, text, jsonb, bigint),
  public.abuse_ban(text[], bigint, text, text, text, text, bigint), public.abuse_unban(text, text, bigint),
  public.abuse_block_domain(text, bigint, text, text, bigint, boolean), public.abuse_unblock_domain(text, text, bigint, boolean),
  public.abuse_dismiss(text, text, bigint), public.abuse_put_settings(jsonb, text, bigint),
  public.abuse_scan(bigint), public.abuse_overview(bigint)
  to service_role;

do $$
declare
  v_job bigint;
begin
  for v_job in select jobid from cron.job where jobname = 'abuse-scan' loop
    perform cron.unschedule(v_job);
  end loop;
  perform cron.schedule('abuse-scan', '*/10 * * * *', $job$select public.abuse_scan((extract(epoch from now()) * 1000)::bigint)$job$);
end $$;

commit;
