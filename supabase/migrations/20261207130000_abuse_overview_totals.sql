-- Abuse and bans page: counts and groups over every open flag, not the first 1,000.
--
-- abuse_overview (20261207120000) cut the open flags to the 1,000 most recently touched
-- before grouping them. Each scan touches every flag, so one large farm filled all 1,000:
-- the page then counted 1,000 flagged accounts and "0 not suspended", showed the farm's
-- domain as 1,000 accounts instead of 2,476, and lost every network-connection group.
--
-- Now the domain and connection groups and the new `totals` read every open flag, and the
-- account list (still at most 1,000 rows) puts accounts that are not suspended first,
-- since those are the ones waiting for a decision. Read-only; nothing else changes.
begin;

create or replace function public.abuse_overview(p_now bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  with open_flags as (
    select f.uid, f.kind, f.reason, coalesce(f.domain, public.email_domain(u.email)) as domain, f.connection, f.evidence,
           f.first_at, f.last_at, u.email, greatest(u.created_at, coalesce(u.linked_at, 0)) as signed_up_at, u.email_verified,
           exists (select 1 from public.account_bans b where b.uid = f.uid and (b.until is null or b.until > p_now)) as banned
      from public.abuse_flags f join public.users u on u.uid = f.uid
     where f.status = 'open' and f.last_at > p_now - 7 * 86400000
  ), flags as (
    select * from open_flags order by banned, last_at desc limit 1000
  )
  select jsonb_build_object(
    'settings', (select to_jsonb(s) from public.abuse_settings s where s.id = 1),
    'totals', jsonb_build_object(
        'flaggedAccounts', (select count(distinct uid) from open_flags),
        'unsuspended', (select count(distinct uid) from open_flags where not banned)),
    'flags', coalesce((select jsonb_agg(jsonb_build_object(
        'uid', uid, 'kind', kind, 'reason', reason, 'domain', domain, 'connection', connection, 'evidence', evidence,
        'firstAt', first_at, 'lastAt', last_at, 'email', email, 'signedUpAt', signed_up_at, 'verified', email_verified, 'banned', banned)
        order by banned, last_at desc)
      from flags), '[]'::jsonb),
    'byDomain', coalesce((select jsonb_agg(g order by g.accounts desc) from (
        select domain, count(distinct uid) as accounts, count(distinct uid) filter (where banned) as banned,
               array_agg(distinct kind) as kinds, max(last_at) as "lastAt",
               exists (select 1 from public.blocked_email_domains d where public.abuse_domain_under(open_flags.domain, d.domain) and (d.until is null or d.until > p_now)) as blocked,
               public.abuse_public_domain(domain) as "publicMailbox"
          from open_flags where domain is not null group by domain) g), '[]'::jsonb),
    'byConnection', coalesce((select jsonb_agg(g order by g.accounts desc) from (
        select connection, count(distinct uid) as accounts, count(distinct uid) filter (where banned) as banned,
               count(distinct domain) as domains, array_agg(distinct kind) as kinds, max(last_at) as "lastAt"
          from open_flags where connection is not null group by connection) g), '[]'::jsonb),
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

revoke all on function public.abuse_overview(bigint) from public, anon, authenticated;
grant execute on function public.abuse_overview(bigint) to service_role;

commit;
