-- Self-service account deletion (services/api/src/accountDeletion.ts).
--
-- NOT YET APPLIED TO PRODUCTION. Apply it before deploying the site code that calls it; until
-- then `POST /v1/account/delete` fails at the database step, after the subscription and the
-- relay steps, and deletes nothing in this database.
--
-- One function, one transaction. What it does with each kind of row:
--
--   erased      rows that are only about the person: activity, usage, sign-in proofs, email
--               preferences and queued mail, bug reports and the replies to them, payout
--               (bank) details, retention events, included-AI limits and invites.
--   anonymised  rows the money ledger or bookkeeping needs, kept with no name, email, photo or
--               bank details on them: withdrawals, earning reviews, advertiser payment orders.
--   kept        money records with no identity on them beyond the opaque account id: ledger
--               entries, receipts, wallet and token ledgers, orders, subscriptions, referral
--               shares, earnings conversions, the admin audit log.
--
-- Unpaid earnings are forfeited by an `adjustment` ledger entry (the ledger is append-only, so
-- this is how a balance goes to zero), and the `users` row becomes a tombstone: status
-- `deleted`, no identity. The tombstone is what stops a still-valid token from recreating the
-- account, and what lets a half-finished deletion be retried.
--
-- Every table and column is looked up before it is touched, so a database a migration behind
-- (or ahead) still runs this cleanly.

alter table public.users drop constraint if exists users_status_check;
alter table public.users add constraint users_status_check check (status in ('active', 'banned', 'deleted'));
alter table public.users add column if not exists deleted_at bigint;

create or replace function public.account_deletion_blank(p_table text, p_column text, p_where text, p_uid text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text;
  v_nullable text;
  v_value text;
  v_count bigint := 0;
begin
  select data_type, is_nullable into v_type, v_nullable
    from information_schema.columns
    where table_schema = 'public' and table_name = p_table and column_name = p_column;
  if v_type is null then return 0; end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_table and column_name = p_where) then
    return 0;
  end if;
  v_value := case
    when v_nullable = 'YES' then 'null'
    when v_type in ('jsonb', 'json') then '''{}''::' || v_type
    when v_type = 'ARRAY' then '''{}'''
    when v_type = 'boolean' then 'false'
    else ''''''
  end;
  execute format('update public.%I set %I = %s where %I = $1', p_table, p_column, v_value, p_where) using p_uid;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.delete_account(p_uid text, p_now bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_counts jsonb := '{}'::jsonb;
  v_email text;
  v_available bigint;
  v_entry text := 'account-deleted-' || p_uid;
  v_n bigint;
  r record;
begin
  if p_uid is null or length(p_uid) = 0 then raise exception 'delete_account: no uid'; end if;
  select lower(email) into v_email from public.users where uid = p_uid for update;

  -- Replies an administrator wrote to this person's reports go with the reports.
  if to_regclass('public.report_replies') is not null then
    delete from public.report_replies where report_id in (select report_id from public.reports where uid = p_uid);
    get diagnostics v_n = row_count; v_counts := v_counts || jsonb_build_object('report_replies', v_n);
  end if;

  -- Erased.
  for r in select * from (values
    ('serves', 'uid'), ('test_serves', 'uid'), ('request_counts', 'uid'), ('activity_daily', 'uid'),
    ('milestones', 'uid'), ('milestone_days', 'uid'), ('reports', 'uid'), ('payout_profiles', 'uid'),
    ('tagflow_user_policies', 'uid'), ('tagflow_usage', 'uid'), ('tagflow_minutes', 'uid'),
    ('ai_model_feedback', 'uid'), ('ai_model_audience_profiles', 'uid'), ('ai_credit_windows', 'uid'),
    ('email_jobs', 'uid'), ('email_preferences', 'uid'), ('email_verification_sends', 'uid'),
    ('email_announcement_jobs', 'uid'), ('email_campaign_sends', 'uid'), ('account_email_proofs', 'uid'),
    ('purchase_receipt_jobs', 'uid'), ('advertiser_welcome_jobs', 'uid'), ('ai_plan_checkouts', 'uid'),
    ('ai_promo_redemptions', 'uid'), ('ai_invitees', 'invitee'), ('ai_invitees', 'inviter'),
    ('ai_invites', 'inviter'), ('ai_boosts', 'uid'), ('ai_plan_gifts', 'uid'),
    ('retention_events', 'uid'), ('retention_daily', 'uid'), ('retention_users', 'uid'),
    ('ai_model_daily_users', 'uid'), ('ad_integrity_beats', 'uid')
  ) as t(tbl, col) loop
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.tbl and column_name = r.col) then
      execute format('delete from public.%I where %I = $1', r.tbl, r.col) using p_uid;
      get diagnostics v_n = row_count;
      if v_n > 0 then v_counts := v_counts || jsonb_build_object(r.tbl, coalesce((v_counts ->> r.tbl)::bigint, 0) + v_n); end if;
    end if;
  end loop;

  -- Anonymised: kept for the books, with nothing on them that names anyone.
  for r in select * from (values
    ('withdrawals', 'legal_name'), ('withdrawals', 'email'), ('withdrawals', 'bank_details'),
    ('withdrawals', 'destination_key_id'), ('withdrawals', 'fields'), ('withdrawals', 'payout_fields'),
    ('earning_reviews', 'email'), ('earning_reviews', 'domain')
  ) as t(tbl, col) loop
    v_n := public.account_deletion_blank(r.tbl, r.col, 'uid', p_uid);
    if v_n > 0 then v_counts := v_counts || jsonb_build_object(r.tbl || '_anonymised', v_n); end if;
  end loop;

  if v_email is not null and to_regclass('public.advertiser_credit_orders') is not null then
    update public.advertiser_credit_orders set customer_email = ''
      where lower(customer_email) = v_email
        and advertiser_id in (select advertiser_id from public.advertisers where p_uid = any(owner_uids));
  end if;

  -- An invite code nobody can use again, and no name shown beside it.
  if to_regclass('public.ref_codes') is not null then
    update public.ref_codes set active = false, show_name = false where owner_uid = p_uid;
  end if;

  -- Unpaid earnings are forfeited, through the ledger. A pending withdrawal is refused before
  -- this function is called, so nothing is in flight.
  select available_micros into v_available from public.balances where uid = p_uid;
  if coalesce(v_available, 0) > 0 and not exists (select 1 from public.ledger_entries where entry_id = v_entry) then
    perform public.append_entry_and_update_balance(
      v_entry, p_uid, 'adjustment', -v_available, null, p_now,
      'Account deleted: unpaid earnings forfeited', 'account-deleted', p_uid, null, null,
      -v_available, 0, 0);
    v_counts := v_counts || jsonb_build_object('earnings_forfeited_micros', v_available);
  end if;

  -- The tombstone.
  update public.users
    set status = 'deleted', email = null, display_name = null, photo_url = null,
        email_verified = false, linked_at = null, deleted_at = p_now
    where uid = p_uid;
  if not found then
    insert into public.users (uid, status, created_at, deleted_at) values (p_uid, 'deleted', p_now, p_now);
  end if;

  insert into public.audit_log (admin_uid, action, subject_uid, at) values (p_uid, 'account-deleted', p_uid, p_now);
  return v_counts;
end;
$$;

revoke all on function public.account_deletion_blank(text, text, text, text) from public, anon, authenticated;
revoke all on function public.delete_account(text, bigint) from public, anon, authenticated;
grant execute on function public.delete_account(text, bigint) to service_role;
