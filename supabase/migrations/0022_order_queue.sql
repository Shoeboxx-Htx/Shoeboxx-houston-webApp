-- ============================================================================
-- Order queue, pickup QR, shipping labels, push alerts and paid holds
-- (Site v2 phase 5).
--
--   * fulfillment_status gains 'packed' (New -> Packed -> Ready -> Picked up /
--     Shipped)
--   * orders.pickup_token — random, unguessable token in the pickup QR (not
--     the order number). Staff scan it to open the handover screen.
--   * orders.label_*      — Shippo label bought from the queue
--   * push_subscriptions  — staff devices that get Web Push order alerts
--   * unit_holds          — a customer paid a deposit to hold a pair for
--                           pickup (deposit counts toward the price)
--   * extend_unit_hold()  — turns a checkout hold into the paid hold
--   * Realtime: orders, unit_holds and in_store_sales are published so the
--     admin hears about new orders instantly (RLS still applies).
-- Idempotent.
-- ============================================================================

alter table orders drop constraint if exists orders_fulfillment_status_check;
alter table orders
  add constraint orders_fulfillment_status_check
  check (fulfillment_status in ('unfulfilled', 'packed', 'shipped', 'delivered', 'ready_for_pickup', 'picked_up'));

alter table orders
  add column if not exists packed_at              timestamptz,
  add column if not exists pickup_token           text,
  add column if not exists label_url              text,
  add column if not exists label_cost             numeric(10,2),
  add column if not exists label_carrier          text,
  add column if not exists label_service          text,
  add column if not exists label_signature        boolean,
  add column if not exists shippo_transaction_id  text,
  add column if not exists label_purchased_at     timestamptz,
  add column if not exists label_purchased_by     uuid;

create unique index if not exists orders_pickup_token_key on orders (pickup_token) where pickup_token is not null;

-- Existing pickup orders get a token too.
update orders
   set pickup_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where fulfillment_method = 'pickup' and pickup_token is null;

-- ---------------------------------------------------------------------------
-- Web Push subscriptions (staff devices)
-- ---------------------------------------------------------------------------
create table if not exists push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  endpoint      text not null unique check (endpoint ~* '^https://'),
  p256dh        text not null,
  auth          text not null,
  user_agent    text,
  last_used_at  timestamptz
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);

alter table push_subscriptions enable row level security;
drop policy if exists push_subscriptions_own on push_subscriptions;
create policy push_subscriptions_own on push_subscriptions
  for all to authenticated
  using (user_id = auth.uid() and is_staff())
  with check (user_id = auth.uid() and is_staff());
revoke all on table push_subscriptions from anon, authenticated;
grant select, insert, update, delete on table push_subscriptions to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Paid holds
-- ---------------------------------------------------------------------------
create table if not exists unit_holds (
  id                     uuid primary key default gen_random_uuid(),
  created_at             timestamptz not null default now(),
  unit_id                uuid references units (id) on delete set null,
  product_id             uuid references products (id) on delete set null,
  customer_id            uuid references customers (id) on delete set null,
  customer_email         text,
  customer_name          text,
  customer_phone         text,
  deposit                numeric(10,2) not null check (deposit >= 0),
  price_at_hold          numeric(10,2) not null check (price_at_hold >= 0),
  stripe_session_id      text unique,
  stripe_payment_intent  text,
  hold_id                uuid,
  pickup_at              timestamptz,
  expires_at             timestamptz not null,
  status                 text not null default 'active'
                           check (status in ('active', 'completed', 'expired', 'canceled', 'refunded')),
  completed_at           timestamptz,
  sale_id                uuid references in_store_sales (id) on delete set null,
  staff_note             text check (staff_note is null or length(staff_note) <= 500)
);
create index if not exists unit_holds_active_idx on unit_holds (expires_at) where status = 'active';
create index if not exists unit_holds_unit_idx on unit_holds (unit_id);

alter table unit_holds enable row level security;
drop policy if exists unit_holds_staff_read on unit_holds;
create policy unit_holds_staff_read on unit_holds
  for select to authenticated using (has_perm('manage_orders') or has_perm('mark_sold'));
drop policy if exists unit_holds_staff_update on unit_holds;
create policy unit_holds_staff_update on unit_holds
  for update to authenticated
  using (has_perm('manage_orders') or has_perm('mark_sold'))
  with check (has_perm('manage_orders') or has_perm('mark_sold'));
revoke all on table unit_holds from anon, authenticated;
grant select on table unit_holds to authenticated;
grant update (status, completed_at, sale_id, staff_note) on table unit_holds to authenticated;
grant select, insert, update, delete on table unit_holds to service_role;

-- Turn a checkout hold into the paid hold: same token, longer expiry.
create or replace function extend_unit_hold(p_unit_id uuid, p_hold_id uuid, p_until timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update units
     set status = 'reserved', reserved_until = p_until, hold_id = p_hold_id
   where id = p_unit_id
     and ((status = 'reserved' and hold_id = p_hold_id) or status = 'available')
   returning id into v_id;
  return v_id is not null;
end;
$$;
revoke all on function extend_unit_hold(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function extend_unit_hold(uuid, uuid, timestamptz) to service_role;

-- Staff release a paid hold early (customer canceled): only if it's still
-- that hold. manage_orders or mark_sold.
create or replace function release_paid_hold(p_hold_row uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit uuid;
  v_hold uuid;
begin
  if coalesce(auth.role(), '') = 'authenticated'
     and not (has_perm('manage_orders') or has_perm('mark_sold')) then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  update unit_holds set status = 'canceled'
   where id = p_hold_row and status = 'active'
   returning unit_id, hold_id into v_unit, v_hold;
  if not found then
    return false;
  end if;
  update units
     set status = 'available', reserved_until = null, hold_id = null
   where id = v_unit and status = 'reserved' and hold_id = v_hold;
  return true;
end;
$$;
revoke all on function release_paid_hold(uuid) from public, anon;
grant execute on function release_paid_hold(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Realtime (Supabase): publish the queue tables. RLS decides who hears what.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['orders', 'unit_holds', 'in_store_sales'] loop
      if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
