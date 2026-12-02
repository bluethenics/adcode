-- The first-deposit match (services/api/src/advertiserOffer.ts, 2026-12-02).
--
-- An advertiser's first deposit of at least `minimum_micros` is matched with `bonus_micros` of
-- ad credit, once. Granted here, inside the webhook's transaction, so a match exists only
-- next to a settled payment:
--
--   * written as its own credit order, `bonus_<order id>`, status 'paid', with a ledger entry
--     of kind 'bonus' - `reconcile_advertiser_credits()` still balances, and the portal can
--     tell matched credit from bought credit;
--   * once per advertiser and once per owner: an owner with a second advertiser account does
--     not get a second match;
--   * a refund or a chargeback on the matched deposit takes the match back, as far as the
--     balance still holds it ('bonus-reversed'), and a dispute that is won returns exactly
--     what it took ('bonus-restored').
--
-- The settings are one row the admin panel edits. It starts ON at $50 for $50, because the
-- owner asked for the offer; Admin > Advertisers > First deposit match switches it off.
-- Everything else in `apply_advertiser_credit_event` is the 20260829110000 version unchanged.
begin;

create table if not exists public.advertiser_offer_settings (
  id integer primary key default 1 check (id = 1),
  enabled boolean not null default true,
  minimum_micros bigint not null default 50000000 check (minimum_micros > 0),
  bonus_micros bigint not null default 50000000 check (bonus_micros > 0),
  ends_at bigint,
  updated_at bigint,
  updated_by text,
  check (bonus_micros <= minimum_micros)
);
insert into public.advertiser_offer_settings (id) values (1) on conflict (id) do nothing;

alter table public.advertiser_offer_settings enable row level security;
alter table public.advertiser_offer_settings force row level security;
revoke all on public.advertiser_offer_settings from public, anon, authenticated;
grant select, insert, update on public.advertiser_offer_settings to service_role;

create or replace function public.apply_advertiser_credit_event(
  p_webhook_id text,
  p_event_type text,
  p_provider_object_id text,
  p_payment_id text,
  p_order_id text,
  p_session_id text,
  p_amount_micros bigint,
  p_currency text,
  p_received_at bigint
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.advertiser_credit_orders%rowtype;
  v_advertiser public.advertisers%rowtype;
  v_offer public.advertiser_offer_settings%rowtype;
  v_bonus public.advertiser_credit_orders%rowtype;
  v_inserted integer;
  v_delta bigint := 0;
  v_removed bigint := 0;
  v_absorbable bigint;
  v_order_net bigint;
  v_bonus_net bigint;
  v_bonus_moved bigint;
  v_funded bigint;
  v_reserved bigint;
  v_event_status text := 'applied';
begin
  insert into public.provider_events (
    webhook_id, event_type, provider_object_id, order_id, status, received_at
  ) values (
    p_webhook_id, p_event_type, p_provider_object_id, p_order_id, 'processing', p_received_at
  ) on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('applied', false, 'reason', 'duplicate');
  end if;

  if p_event_type = 'purchase' then
    select * into v_order from public.advertiser_credit_orders
      where order_id = p_order_id for update;
  else
    select * into v_order from public.advertiser_credit_orders
      where provider_payment_id = p_payment_id for update;
  end if;

  if not found then
    update public.provider_events set status = 'ignored' where webhook_id = p_webhook_id;
    return jsonb_build_object('applied', false, 'reason', 'ignored');
  end if;

  select * into v_advertiser from public.advertisers
    where advertiser_id = v_order.advertiser_id for update;
  if not found then
    update public.provider_events set status = 'ignored' where webhook_id = p_webhook_id;
    return jsonb_build_object('applied', false, 'reason', 'ignored');
  end if;

  select coalesce(sum(amount_micros), 0) into v_order_net
    from public.advertiser_credit_entries where order_id = v_order.order_id;

  if p_event_type = 'purchase' then
    if v_order.status <> 'checkout_created'
       or v_order.amount_micros <> p_amount_micros
       or v_order.currency <> p_currency
       or v_order.provider_session_id <> p_session_id then
      update public.advertiser_credit_orders
        set status = 'review_required', updated_at = p_received_at
        where order_id = v_order.order_id;
      update public.provider_events set status = 'review_required' where webhook_id = p_webhook_id;
      return jsonb_build_object('applied', false, 'reason', 'review_required');
    end if;

    update public.advertisers
      set funded_micros = funded_micros + v_order.amount_micros
      where advertiser_id = v_order.advertiser_id;
    update public.advertiser_credit_orders
      set status = 'paid', provider_payment_id = p_payment_id, updated_at = p_received_at
      where order_id = v_order.order_id;
    insert into public.advertiser_credit_entries (
      entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
    ) values (
      p_webhook_id, v_order.advertiser_id, v_order.order_id, 'purchase',
      v_order.amount_micros, p_provider_object_id, p_received_at
    );

    -- The match. The advertiser row is locked above, so two deposits of one advertiser
    -- cannot both see "not matched yet".
    select * into v_offer from public.advertiser_offer_settings where id = 1;
    if found
       and v_offer.enabled
       and (v_offer.ends_at is null or p_received_at < v_offer.ends_at)
       and v_order.amount_micros >= v_offer.minimum_micros
       and not exists (
         select 1
           from public.advertiser_credit_orders o
           join public.advertisers a on a.advertiser_id = o.advertiser_id
          where o.order_id like 'bonus\_%' escape '\'
            and (a.advertiser_id = v_advertiser.advertiser_id or a.owner_uids && v_advertiser.owner_uids)
       ) then
      insert into public.advertiser_credit_orders (
        order_id, advertiser_id, amount_micros, currency, billing_country, customer_email,
        status, provider_session_id, checkout_url, provider_payment_id, created_at, updated_at
      ) values (
        'bonus_' || v_order.order_id, v_order.advertiser_id, v_offer.bonus_micros, 'USD',
        v_order.billing_country, v_order.customer_email, 'paid', null, null, null,
        p_received_at, p_received_at
      );
      insert into public.advertiser_credit_entries (
        entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
      ) values (
        'bonus:' || p_webhook_id, v_order.advertiser_id, 'bonus_' || v_order.order_id, 'bonus',
        v_offer.bonus_micros, 'bonus:' || v_order.order_id, p_received_at
      );
      update public.advertisers
        set funded_micros = funded_micros + v_offer.bonus_micros
        where advertiser_id = v_order.advertiser_id;
    end if;

  elsif p_event_type in ('refund', 'dispute-opened') then
    v_absorbable := greatest(v_order_net, 0);
    v_removed := least(p_amount_micros, v_absorbable, greatest(v_advertiser.funded_micros, 0));
    if p_amount_micros > v_absorbable then
      v_event_status := 'review_required';
    end if;
    v_delta := -v_removed;
    update public.advertisers
      set funded_micros = funded_micros + v_delta
      where advertiser_id = v_order.advertiser_id;
    insert into public.advertiser_credit_entries (
      entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
    ) values (
      p_webhook_id, v_order.advertiser_id, v_order.order_id, p_event_type,
      v_delta, p_provider_object_id, p_received_at
    );

    -- Money going back takes its match with it, as far as the balance still holds it.
    select * into v_bonus from public.advertiser_credit_orders
      where order_id = 'bonus_' || v_order.order_id for update;
    if found then
      select coalesce(sum(amount_micros), 0) into v_bonus_net
        from public.advertiser_credit_entries where order_id = v_bonus.order_id;
      select funded_micros into v_funded from public.advertisers
        where advertiser_id = v_order.advertiser_id;
      v_bonus_moved := least(greatest(v_bonus_net, 0), greatest(v_funded, 0));
      if v_bonus_moved > 0 then
        update public.advertisers
          set funded_micros = funded_micros - v_bonus_moved
          where advertiser_id = v_order.advertiser_id;
        insert into public.advertiser_credit_entries (
          entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
        ) values (
          'bonus-reversed:' || p_webhook_id, v_order.advertiser_id, v_bonus.order_id, 'bonus-reversed',
          -v_bonus_moved, p_provider_object_id, p_received_at
        );
      end if;
      update public.advertiser_credit_orders
        set status = 'reversed', updated_at = p_received_at
        where order_id = v_bonus.order_id;
    end if;

  elsif p_event_type = 'dispute-release' then
    select coalesce(greatest(-amount_micros, 0), 0) into v_delta
      from public.advertiser_credit_entries
      where kind = 'dispute-opened' and provider_object_id = p_provider_object_id;
    v_delta := coalesce(v_delta, 0);
    update public.advertisers
      set funded_micros = funded_micros + v_delta
      where advertiser_id = v_order.advertiser_id;
    insert into public.advertiser_credit_entries (
      entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
    ) values (
      p_webhook_id, v_order.advertiser_id, v_order.order_id, p_event_type,
      v_delta, p_provider_object_id, p_received_at
    );

    -- A won dispute returns exactly the match that opening it took.
    select coalesce(greatest(-amount_micros, 0), 0) into v_bonus_moved
      from public.advertiser_credit_entries
      where kind = 'bonus-reversed' and provider_object_id = p_provider_object_id;
    v_bonus_moved := coalesce(v_bonus_moved, 0);
    if v_bonus_moved > 0 then
      update public.advertisers
        set funded_micros = funded_micros + v_bonus_moved
        where advertiser_id = v_order.advertiser_id;
      insert into public.advertiser_credit_entries (
        entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
      ) values (
        'bonus-restored:' || p_webhook_id, v_order.advertiser_id, 'bonus_' || v_order.order_id,
        'bonus-restored', v_bonus_moved, p_provider_object_id, p_received_at
      );
      update public.advertiser_credit_orders
        set status = 'paid', updated_at = p_received_at
        where order_id = 'bonus_' || v_order.order_id;
    end if;

  elsif p_event_type = 'dispute-final' then
    insert into public.advertiser_credit_entries (
      entry_id, advertiser_id, order_id, kind, amount_micros, provider_object_id, created_at
    ) values (
      p_webhook_id, v_order.advertiser_id, v_order.order_id, 'dispute-final',
      0, p_provider_object_id, p_received_at
    );
  end if;

  select funded_micros, reserved_micros into v_funded, v_reserved
    from public.advertisers where advertiser_id = v_order.advertiser_id;
  if v_funded < v_reserved then
    update public.advertisers set status = 'suspended'
      where advertiser_id = v_order.advertiser_id;
    update public.campaigns set status = 'paused'
      where advertiser_id = v_order.advertiser_id and status = 'active';
  end if;

  if p_event_type <> 'purchase' then
    select coalesce(sum(amount_micros), 0) into v_order_net
      from public.advertiser_credit_entries where order_id = v_order.order_id;

    update public.advertiser_credit_orders
      set status = case
        when p_event_type = 'dispute-opened' then 'disputed'
        when p_event_type = 'dispute-final' then 'reversed'
        when v_order_net <= 0 then 'reversed'
        when v_order_net < v_order.amount_micros then 'partially_reversed'
        else 'paid'
      end,
      updated_at = p_received_at
      where order_id = v_order.order_id;
  end if;

  update public.provider_events set status = v_event_status, order_id = v_order.order_id
    where webhook_id = p_webhook_id;
  return jsonb_build_object(
    'applied', true, 'reason', 'applied', 'advertiserId', v_order.advertiser_id
  );
end;
$$;

revoke all on function public.apply_advertiser_credit_event(
  text,text,text,text,text,text,bigint,text,bigint
) from anon, authenticated;

commit;
