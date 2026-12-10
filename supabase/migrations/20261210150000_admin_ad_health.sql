-- Real-time, un-truncated advertising delivery, traffic diagnostics, and Advertiser API health
-- snapshot for the admin panel (services/api/src/adHealth.ts, 2026-12-10).
--
-- Aggregates directly in Postgres so high-volume windows (24h / 7d serves and receipts) are never
-- truncated by PostgREST's 1,000-row limit and return in a single round-trip.
-- Server-only: service_role execute only.
begin;

create or replace function public.admin_ad_health_snapshot(
  p_since bigint,
  p_now bigint,
  p_bucket_ms bigint
)
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  with
  win_serves as (
    select
      serve_id,
      uid,
      campaign_id,
      served_at,
      expires_at,
      coalesce(test, false) as is_test
    from public.serves
    where served_at >= p_since and served_at <= p_now
  ),
  win_receipts as (
    select
      receipt_id,
      uid,
      campaign_id,
      outcome,
      cost_micros,
      created_at
    from public.receipts
    where created_at >= p_since and created_at <= p_now
  ),
  life_serves as (
    select
      campaign_id,
      count(*)::int as serves,
      max(served_at) as last_served_at
    from public.serves
    group by campaign_id
  ),
  life_receipts as (
    select
      campaign_id,
      count(*) filter (where outcome = 'impression')::int as impressions,
      count(*) filter (where outcome = 'click')::int as clicks,
      max(created_at) as last_impression_at
    from public.receipts
    group by campaign_id
  ),
  camp_win_serves as (
    select
      campaign_id,
      count(*) filter (where not is_test)::int as serves,
      count(distinct uid) filter (where not is_test)::int as unique_users,
      max(served_at) filter (where not is_test) as last_served_at
    from win_serves
    group by campaign_id
  ),
  camp_win_receipts as (
    select
      campaign_id,
      count(*) filter (where outcome = 'impression' and cost_micros > 0)::int as impressions,
      count(*) filter (where outcome = 'click' and cost_micros > 0)::int as clicks,
      count(*) filter (where cost_micros = 0)::int as unbilled_receipts,
      coalesce(sum(cost_micros), 0)::bigint as spent_micros,
      max(created_at) as last_impression_at
    from win_receipts
    group by campaign_id
  ),
  camp_creatives as (
    select
      campaign_id,
      count(*) filter (where status = 'approved')::int as approved,
      count(*) filter (where status = 'pending')::int as pending,
      count(*) filter (where status = 'rejected')::int as rejected,
      count(*) filter (
        where status = 'approved'
          and (
            (logo_light like 'https://%' and logo_light not like 'https://adcode.bluethenics.com/%')
            or (logo_dark like 'https://%' and logo_dark not like 'https://adcode.bluethenics.com/%')
          )
      )::int as off_origin_logos
    from public.creatives
    group by campaign_id
  ),
  serve_buckets as (
    select
      (p_since + floor((served_at - p_since)::numeric / greatest(p_bucket_ms, 60000))::bigint * greatest(p_bucket_ms, 60000)) as bucket_at,
      count(*) filter (where not is_test)::int as serves
    from win_serves
    group by 1
  ),
  receipt_buckets as (
    select
      (p_since + floor((created_at - p_since)::numeric / greatest(p_bucket_ms, 60000))::bigint * greatest(p_bucket_ms, 60000)) as bucket_at,
      count(*) filter (where outcome = 'impression' and cost_micros > 0)::int as impressions,
      count(*) filter (where outcome = 'click' and cost_micros > 0)::int as clicks
    from win_receipts
    group by 1
  ),
  all_buckets as (
    select
      coalesce(s.bucket_at, r.bucket_at) as at,
      coalesce(s.serves, 0) as serves,
      coalesce(r.impressions, 0) as impressions,
      coalesce(r.clicks, 0) as clicks
    from serve_buckets s
    full outer join receipt_buckets r on r.bucket_at = s.bucket_at
    order by 1 asc
  )
  select jsonb_build_object(
    'config', coalesce((
      select jsonb_build_object(
        'killSwitch', sc.kill_switch,
        'minIntervalMs', sc.min_interval_ms,
        'dailyCap', sc.daily_cap,
        'defaultCpmMicros', sc.default_cpm_micros::text,
        'floorCpmMicros', sc.floor_cpm_micros::text,
        'revSharePercent', sc.rev_share_percent,
        'serveTtlMs', sc.serve_ttl_ms,
        'rateWindowMs', sc.rate_window_ms,
        'requestsPerWindow', sc.requests_per_window
      )
      from public.serving_config sc
      where sc.id = 1
    ), '{}'::jsonb),

    'windowTotals', jsonb_build_object(
      'serves', coalesce((select count(*) filter (where not is_test)::int from win_serves), 0),
      'testServes', coalesce((select count(*) filter (where is_test)::int from win_serves), 0),
      'uniqueUsers', coalesce((select count(distinct uid) filter (where not is_test)::int from win_serves), 0),
      'expiredServes', coalesce((select count(*) filter (where not is_test and expires_at <= p_now)::int from win_serves), 0),
      'impressions', coalesce((select count(*) filter (where outcome = 'impression' and cost_micros > 0)::int from win_receipts), 0),
      'clicks', coalesce((select count(*) filter (where outcome = 'click' and cost_micros > 0)::int from win_receipts), 0),
      'unbilledReceipts', coalesce((select count(*) filter (where cost_micros = 0)::int from win_receipts), 0),
      'spentMicros', coalesce((select sum(cost_micros)::text from win_receipts), '0')
    ),

    'timeline', coalesce((
      select jsonb_agg(jsonb_build_object(
        'at', b.at,
        'serves', b.serves,
        'impressions', b.impressions,
        'clicks', b.clicks
      ) order by b.at asc)
      from all_buckets b
    ), '[]'::jsonb),

    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'campaignId', c.campaign_id,
        'advertiserId', c.advertiser_id,
        'advertiserName', coalesce(a.name, c.advertiser_id),
        'advertiserSuspended', coalesce(a.status = 'suspended', false),
        'name', c.name,
        'status', c.status,
        'createdAt', c.created_at,
        'cpmMicros', c.cpm_micros::text,
        'budgetMicros', c.budget_micros::text,
        'spentMicros', coalesce(cs.spent_micros, 0)::text,
        'targetTags', coalesce(to_jsonb(c.target_tags), '[]'::jsonb),
        'approvedCreatives', coalesce(ck.approved, 0),
        'pendingCreatives', coalesce(ck.pending, 0),
        'rejectedCreatives', coalesce(ck.rejected, 0),
        'offOriginLogos', coalesce(ck.off_origin_logos, 0),
        'windowServes', coalesce(ws.serves, 0),
        'windowUniqueUsers', coalesce(ws.unique_users, 0),
        'windowImpressions', coalesce(wr.impressions, 0),
        'windowClicks', coalesce(wr.clicks, 0),
        'windowUnbilledReceipts', coalesce(wr.unbilled_receipts, 0),
        'windowSpentMicros', coalesce(wr.spent_micros, 0)::text,
        'lifetimeServes', coalesce(ls.serves, 0),
        'lifetimeImpressions', coalesce(lr.impressions, 0),
        'lifetimeClicks', coalesce(lr.clicks, 0),
        'lastServedAt', coalesce(ws.last_served_at, ls.last_served_at),
        'lastImpressionAt', coalesce(wr.last_impression_at, lr.last_impression_at)
      ) order by
        case when c.status = 'active' then 0 when c.status = 'paused' then 1 else 2 end,
        coalesce(ws.serves, 0) desc,
        c.created_at desc
      )
      from public.campaigns c
      left join public.advertisers a on a.advertiser_id = c.advertiser_id
      left join public.campaign_spend cs on cs.campaign_id = c.campaign_id
      left join camp_creatives ck on ck.campaign_id = c.campaign_id
      left join camp_win_serves ws on ws.campaign_id = c.campaign_id
      left join camp_win_receipts wr on wr.campaign_id = c.campaign_id
      left join life_serves ls on ls.campaign_id = c.campaign_id
      left join life_receipts lr on lr.campaign_id = c.campaign_id
    ), '[]'::jsonb),

    'advertiserApi', jsonb_build_object(
      'liveKeys', coalesce((select count(*) filter (where revoked_at is null and mode = 'live')::int from public.advertiser_api_keys), 0),
      'testKeys', coalesce((select count(*) filter (where revoked_at is null and mode = 'test')::int from public.advertiser_api_keys), 0),
      'revokedKeys', coalesce((select count(*) filter (where revoked_at is not null)::int from public.advertiser_api_keys), 0),
      'keysUsedInWindow', coalesce((select count(*) filter (where revoked_at is null and last_used_at is not null and last_used_at >= p_since)::int from public.advertiser_api_keys), 0),
      'clicksInWindow', coalesce((select count(*) filter (where not coalesce(test, false) and clicked_at >= p_since and clicked_at <= p_now)::int from public.advertiser_clicks), 0),
      'conversionsInWindow', coalesce((select count(*) filter (where not coalesce(test, false) and received_at >= p_since and received_at <= p_now)::int from public.advertiser_conversions), 0),
      'testConversionsInWindow', coalesce((select count(*) filter (where coalesce(test, false) and received_at >= p_since and received_at <= p_now)::int from public.advertiser_conversions), 0),
      'lastConversionAt', (select max(received_at) from public.advertiser_conversions where not coalesce(test, false)),
      'keys', coalesce((
        select jsonb_agg(jsonb_build_object(
          'keyId', k.key_id,
          'advertiserId', k.advertiser_id,
          'advertiserName', coalesce(a.name, k.advertiser_id),
          'name', k.name,
          'displayPrefix', k.display_prefix,
          'mode', k.mode,
          'scopes', coalesce(to_jsonb(k.scopes), '[]'::jsonb),
          'createdAt', k.created_at,
          'lastUsedAt', k.last_used_at
        ) order by coalesce(k.last_used_at, k.created_at) desc)
        from (
          select * from public.advertiser_api_keys
          where revoked_at is null
          order by coalesce(last_used_at, created_at) desc
          limit 25
        ) k
        left join public.advertisers a on a.advertiser_id = k.advertiser_id
      ), '[]'::jsonb),
      'recentEvents', coalesce((
        select jsonb_agg(jsonb_build_object(
          'advertiserId', e.advertiser_id,
          'advertiserName', coalesce(a.name, e.advertiser_id),
          'campaignId', e.campaign_id,
          'campaignName', coalesce(c.name, e.campaign_id),
          'kind', e.kind,
          'reason', e.reason,
          'amountMicros', case when e.amount_micros is null then null else e.amount_micros::text end,
          'at', e.at
        ) order by e.at desc)
        from (
          select * from public.advertiser_events
          where at >= p_since
          order by at desc
          limit 25
        ) e
        left join public.advertisers a on a.advertiser_id = e.advertiser_id
        left join public.campaigns c on c.campaign_id = e.campaign_id
      ), '[]'::jsonb)
    ),

    'networks', jsonb_build_object(
      'breakers', coalesce((
        select jsonb_agg(jsonb_build_object(
          'network', b.network,
          'open', b.open,
          'reason', b.reason,
          'openedAt', b.opened_at,
          'closedAt', b.closed_at
        ) order by b.open desc, b.opened_at desc)
        from public.ad_network_breakers b
      ), '[]'::jsonb),
      'integrityAlerts', coalesce((
        select jsonb_agg(jsonb_build_object(
          'network', al.network,
          'reason', al.reason,
          'details', al.details,
          'at', al.at
        ) order by al.at desc)
        from (
          select * from public.ad_integrity_alerts
          order by at desc
          limit 25
        ) al
      ), '[]'::jsonb),
      'eventsInWindow', coalesce((
        select jsonb_agg(jsonb_build_object(
          'networkId', ev.network_id,
          'event', ev.event,
          'count', ev.cnt
        ) order by ev.cnt desc)
        from (
          select network_id, event, count(*)::int as cnt
          from public.ad_network_events
          where created_at >= p_since and created_at <= p_now
          group by network_id, event
        ) ev
      ), '[]'::jsonb),
      'configured', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', ns.id,
          'name', coalesce(ns.config->>'name', ns.id),
          'provider', coalesce(ns.config->>'provider', 'unknown'),
          'enabled', coalesce((ns.config->>'enabled')::boolean, false),
          'updatedAt', ns.updated_at
        ) order by ns.id asc)
        from public.ad_network_settings ns
      ), '[]'::jsonb)
    )
  );
$$;

revoke all on function public.admin_ad_health_snapshot(bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.admin_ad_health_snapshot(bigint, bigint, bigint) to service_role;

commit;
