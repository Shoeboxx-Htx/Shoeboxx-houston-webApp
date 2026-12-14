-- ============================================================================
-- Store credit ledger (Site v2 plan, "Store credit and trade-ins").
--
-- Credit lives in Supabase, not Stripe (Stripe's customer balance only works
-- on invoices, not one-off Checkout payments).
--
--   credit_ledger — one row per movement, in cents:
--       + issue  (trade_in | promo | adjustment)
--       - spend  (redemption, or a negative adjustment)
--     status: pending | posted | void
--     balance            = sum of POSTED rows
--     spendable          = balance + still-open PENDING spends (they are
--                          already promised to a checkout, so they can't be
--                          spent twice)
--     pending trade-in   = credit promised for a pair the store hasn't
--                          received yet (not spendable)
--
-- Spending online: the server reserves credit (a pending redemption row) in
-- the same step as the checkout, a one-time Stripe coupon covers it, the
-- webhook POSTS it on checkout.session.completed and VOIDS it on expiry.
-- Credit covering the whole order skips Stripe (complete_credit_order).
-- In store: staff spend credit from the customer's admin page.
--
-- Access:
--   * Staff with the new manage_credit permission read the ledger. Every
--     write goes through the SECURITY DEFINER functions below, which are
--     service_role only (server actions check the permission first).
--   * A signed-in customer reads their OWN rows (balance + history).
-- Idempotent: safe to run more than once.
-- ============================================================================

create table if not exists credit_ledger (
  id                 uuid primary key default gen_random_uuid(),
  created_at         timestamptz not null default now(),
  customer_id        uuid not null references customers (id) on delete restrict,
  amount_cents       integer not null,
  reason             text not null,
  status             text not null default 'posted',
  order_id           uuid references orders (id) on delete set null,
  unit_id            uuid references units (id) on delete set null,
  -- The Stripe Checkout session a pending redemption belongs to.
  stripe_session_id  text,
  -- Pending redemptions stop counting against the balance after this (the
  -- checkout they were reserved for has expired). Null = never.
  hold_expires_at    timestamptz,
  note               text,
  created_by         uuid,
  posted_at          timestamptz,
  voided_at          timestamptz,
  constraint credit_ledger_amount_nonzero check (amount_cents <> 0),
  constraint credit_ledger_amount_max check (abs(amount_cents) <= 10000000),
  constraint credit_ledger_reason_check check (reason in ('trade_in', 'promo', 'adjustment', 'redemption')),
  constraint credit_ledger_status_check check (status in ('pending', 'posted', 'void')),
  -- Issues are positive, spends negative; adjustments can go either way.
  constraint credit_ledger_sign check (
    (reason in ('trade_in', 'promo') and amount_cents > 0)
    or (reason = 'redemption' and amount_cents < 0)
    or reason = 'adjustment'
  ),
  constraint credit_ledger_note_len check (note is null or length(note) <= 500)
);

create index if not exists credit_ledger_customer_idx on credit_ledger (customer_id, created_at desc);
create index if not exists credit_ledger_open_idx on credit_ledger (customer_id) where status = 'pending';
create unique index if not exists credit_ledger_session_uidx
  on credit_ledger (stripe_session_id) where stripe_session_id is not null and reason = 'redemption';
create index if not exists credit_ledger_order_idx on credit_ledger (order_id) where order_id is not null;

-- How the order was paid for (card, card + credit, or credit only) and how
-- much store credit went toward it. Revenue stays the pair's full price:
-- credit is money the store already owed the customer.
alter table orders add column if not exists credit_applied numeric(10,2) not null default 0;
alter table orders add column if not exists payment_method text not null default 'card';
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_payment_method_check') then
    alter table orders add constraint orders_payment_method_check
      check (payment_method in ('card', 'card_and_credit', 'store_credit'));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Balance
-- ---------------------------------------------------------------------------
create or replace function credit_balance(p_customer_id uuid)
returns table (posted_cents bigint, spendable_cents bigint, pending_in_cents bigint)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce(sum(amount_cents) filter (where status = 'posted'), 0)::bigint,
    (coalesce(sum(amount_cents) filter (where status = 'posted'), 0)
      + coalesce(sum(amount_cents) filter (
          where status = 'pending' and amount_cents < 0
            and (hold_expires_at is null or hold_expires_at > now())
        ), 0))::bigint,
    coalesce(sum(amount_cents) filter (where status = 'pending' and amount_cents > 0), 0)::bigint
  from credit_ledger
  where customer_id = p_customer_id;
$$;

-- ---------------------------------------------------------------------------
-- Reserve credit for a checkout: a PENDING redemption for up to p_max_cents.
-- The customer row is locked so two checkouts can't both spend the same
-- dollars. Returns the row id + amount, or nothing if there's no credit.
-- ---------------------------------------------------------------------------
create or replace function reserve_credit(
  p_customer_id uuid,
  p_max_cents   integer,
  p_minutes     integer default 40,
  p_note        text default null
)
returns table (entry_id uuid, amount_cents integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_spendable bigint;
  v_amount integer;
  v_id uuid;
begin
  if p_max_cents is null or p_max_cents <= 0 then return; end if;
  perform 1 from customers where id = p_customer_id for update;
  if not found then return; end if;

  select b.spendable_cents into v_spendable from credit_balance(p_customer_id) b;
  v_amount := least(coalesce(v_spendable, 0), p_max_cents)::integer;
  if v_amount <= 0 then return; end if;

  insert into credit_ledger (customer_id, amount_cents, reason, status, hold_expires_at, note)
  values (p_customer_id, -v_amount, 'redemption', 'pending',
          now() + make_interval(mins => least(greatest(coalesce(p_minutes, 40), 5), 24 * 60)),
          left(p_note, 500))
  returning id into v_id;

  entry_id := v_id;
  amount_cents := v_amount;
  return next;
end;
$$;

-- Attach the Stripe session to a pending redemption (after the session exists).
create or replace function attach_credit_session(p_entry_id uuid, p_session_id text)
returns boolean
language sql
security definer
set search_path = public
as $$
  with u as (
    update credit_ledger set stripe_session_id = p_session_id
     where id = p_entry_id and status = 'pending' and reason = 'redemption'
    returning 1
  )
  select exists (select 1 from u);
$$;

-- pending -> posted. Idempotent: posting a posted row is a no-op success.
create or replace function post_credit_entry(p_entry_id uuid, p_order_id uuid default null)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_status text;
begin
  select status into v_status from credit_ledger where id = p_entry_id for update;
  if v_status is null then return false; end if;
  if v_status = 'posted' then
    if p_order_id is not null then
      update credit_ledger set order_id = coalesce(order_id, p_order_id) where id = p_entry_id;
    end if;
    return true;
  end if;
  -- A voided redemption whose checkout was paid after all (late webhook):
  -- the customer used the coupon, so the spend stands.
  update credit_ledger
     set status = 'posted', posted_at = now(), voided_at = null,
         order_id = coalesce(p_order_id, order_id), hold_expires_at = null
   where id = p_entry_id;
  return true;
end;
$$;

-- pending -> void. Never voids a posted row (use a reversing adjustment).
create or replace function void_credit_entry(p_entry_id uuid)
returns boolean
language sql
security definer
set search_path = public
as $$
  with u as (
    update credit_ledger set status = 'void', voided_at = now()
     where id = p_entry_id and status = 'pending'
    returning 1
  )
  select exists (select 1 from u);
$$;

-- Give back a POSTED redemption (e.g. the pair it paid for was refunded):
-- writes a positive adjustment so the history stays append-only.
create or replace function reverse_credit_redemption(p_entry_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  r credit_ledger%rowtype;
  v_id uuid;
begin
  select * into r from credit_ledger where id = p_entry_id for update;
  if r.id is null or r.reason <> 'redemption' then return null; end if;
  if r.status = 'pending' then
    update credit_ledger set status = 'void', voided_at = now() where id = r.id;
    return r.id;
  end if;
  if r.status <> 'posted' then return null; end if;
  -- Only once per redemption.
  select id into v_id from credit_ledger
   where reason = 'adjustment' and note = 'Reversal of ' || r.id::text;
  if v_id is not null then return v_id; end if;
  insert into credit_ledger (customer_id, amount_cents, reason, status, order_id, unit_id, note, posted_at)
  values (r.customer_id, -r.amount_cents, 'adjustment', 'posted', r.order_id, r.unit_id,
          'Reversal of ' || r.id::text, now())
  returning id into v_id;
  if p_note is not null then
    update credit_ledger set note = left(note || ' — ' || p_note, 500) where id = v_id;
  end if;
  return v_id;
end;
$$;

-- Staff issue/spend (promo, adjustment, in-store redemption) — posted now.
-- Spends can't take the balance below zero.
create or replace function staff_credit_entry(
  p_customer_id uuid,
  p_amount_cents integer,
  p_reason text,
  p_note text,
  p_staff_id uuid,
  p_unit_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_spendable bigint;
  v_id uuid;
begin
  if p_reason not in ('promo', 'adjustment', 'redemption') then
    raise exception 'Invalid reason' using errcode = '22023';
  end if;
  perform 1 from customers where id = p_customer_id for update;
  if not found then raise exception 'Customer not found' using errcode = 'P0002'; end if;
  if p_amount_cents < 0 then
    select b.spendable_cents into v_spendable from credit_balance(p_customer_id) b;
    if coalesce(v_spendable, 0) + p_amount_cents < 0 then
      raise exception 'Not enough store credit' using errcode = '22023';
    end if;
  end if;
  insert into credit_ledger (customer_id, amount_cents, reason, status, note, created_by, unit_id, posted_at)
  values (p_customer_id, p_amount_cents, p_reason, 'posted', left(p_note, 500), p_staff_id, p_unit_id, now())
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Credit covers the whole order: no Stripe. Runs after reserve_unit_hold.
-- Atomically: check credit, create the order, mark the pair sold for this
-- hold, and post the redemption. Returns the order id, or null if the hold
-- was lost or the credit isn't there (the caller releases the hold).
-- ---------------------------------------------------------------------------
create or replace function complete_credit_order(
  p_unit_id        uuid,
  p_hold_id        uuid,
  p_customer_id    uuid,
  p_user_id        uuid,
  p_subtotal_cents integer,
  p_tax_cents      integer,
  p_email          text,
  p_name           text,
  p_phone          text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_total integer := p_subtotal_cents + greatest(coalesce(p_tax_cents, 0), 0);
  v_spendable bigint;
  v_order uuid;
  v_unit uuid;
begin
  if p_subtotal_cents <= 0 then return null; end if;
  perform 1 from customers where id = p_customer_id for update;
  if not found then return null; end if;
  select b.spendable_cents into v_spendable from credit_balance(p_customer_id) b;
  if coalesce(v_spendable, 0) < v_total then return null; end if;

  insert into orders (unit_id, customer_id, customer_email, customer_name, customer_phone,
                      amount, currency, payment_status, subtotal, tax_amount, shipping_amount,
                      fulfillment_method, credit_applied, payment_method, terms_accepted_at)
  values (p_unit_id, p_user_id, p_email, p_name, p_phone,
          v_total / 100.0, 'usd', 'paid', p_subtotal_cents / 100.0,
          greatest(coalesce(p_tax_cents, 0), 0) / 100.0, 0,
          'pickup', v_total / 100.0, 'store_credit', now())
  returning id into v_order;

  update units u
     set status = 'sold', sale_channel = 'online',
         sold_price = p_subtotal_cents / 100.0, sold_price_estimated = false,
         sold_at = now(), order_id = v_order, reserved_until = null, hold_id = null,
         buyer_id = p_customer_id
   where u.id = p_unit_id and u.status = 'reserved' and u.hold_id = p_hold_id
  returning u.id into v_unit;

  if v_unit is null then
    raise exception 'hold lost' using errcode = 'P0001';
  end if;

  insert into credit_ledger (customer_id, amount_cents, reason, status, order_id, unit_id, note, posted_at)
  values (p_customer_id, -v_total, 'redemption', 'posted', v_order, p_unit_id, 'Online order paid in full with store credit', now());

  return v_order;
exception
  when sqlstate 'P0001' then
    return null;
end;
$$;

-- Lazy cleanup: void pending redemptions whose checkout is long gone.
create or replace function void_stale_credit_holds()
returns int
language sql
security definer
set search_path = public
as $$
  with u as (
    update credit_ledger set status = 'void', voided_at = now()
     where status = 'pending' and reason = 'redemption'
       and hold_expires_at is not null and hold_expires_at < now() - interval '1 day'
    returning 1
  )
  select count(*)::int from u;
$$;

revoke all on function credit_balance(uuid) from public, anon, authenticated;
revoke all on function reserve_credit(uuid, integer, integer, text) from public, anon, authenticated;
revoke all on function attach_credit_session(uuid, text) from public, anon, authenticated;
revoke all on function post_credit_entry(uuid, uuid) from public, anon, authenticated;
revoke all on function void_credit_entry(uuid) from public, anon, authenticated;
revoke all on function reverse_credit_redemption(uuid, text) from public, anon, authenticated;
revoke all on function staff_credit_entry(uuid, integer, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function complete_credit_order(uuid, uuid, uuid, uuid, integer, integer, text, text, text) from public, anon, authenticated;
revoke all on function void_stale_credit_holds() from public, anon, authenticated;
grant execute on function credit_balance(uuid) to service_role;
grant execute on function reserve_credit(uuid, integer, integer, text) to service_role;
grant execute on function attach_credit_session(uuid, text) to service_role;
grant execute on function post_credit_entry(uuid, uuid) to service_role;
grant execute on function void_credit_entry(uuid) to service_role;
grant execute on function reverse_credit_redemption(uuid, text) to service_role;
grant execute on function staff_credit_entry(uuid, integer, text, text, uuid, uuid) to service_role;
grant execute on function complete_credit_order(uuid, uuid, uuid, uuid, integer, integer, text, text, text) to service_role;
grant execute on function void_stale_credit_holds() to service_role;

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table credit_ledger enable row level security;

drop policy if exists credit_ledger_staff_read on credit_ledger;
create policy credit_ledger_staff_read on credit_ledger
  for select to authenticated using (has_perm('manage_credit'));

drop policy if exists credit_ledger_self_read on credit_ledger;
create policy credit_ledger_self_read on credit_ledger
  for select to authenticated
  using (exists (select 1 from customers c where c.id = credit_ledger.customer_id and c.user_id = auth.uid()));

-- Per-customer balances for the admin Credit page (manage_credit only; the
-- view runs as its owner, so it filters on the caller's permission itself).
drop view if exists credit_balances;
create view credit_balances with (security_barrier = true) as
  select l.customer_id,
         coalesce(sum(l.amount_cents) filter (where l.status = 'posted'), 0)::bigint as posted_cents,
         coalesce(sum(l.amount_cents) filter (where l.status = 'pending' and l.amount_cents > 0), 0)::bigint as pending_in_cents,
         max(l.created_at) as last_activity_at
    from credit_ledger l
   where has_perm('manage_credit')
   group by l.customer_id;
revoke all on table credit_balances from anon, authenticated;
grant select on table credit_balances to authenticated, service_role;

revoke all on table credit_ledger from anon, authenticated;
grant select on table credit_ledger to authenticated;
grant select, insert, update on table credit_ledger to service_role;
