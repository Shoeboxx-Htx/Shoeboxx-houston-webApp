-- ============================================================================
-- Order fulfillment: ship status + tracking, and the buyer's name/phone as
-- real columns (the phone was collected at checkout but never stored).
-- Values of fulfillment_status mirror FULFILLMENT_STATUSES in
-- src/lib/constants.ts.
-- ============================================================================

alter table orders
  add column if not exists fulfillment_status text not null default 'unfulfilled',
  add column if not exists carrier          text,
  add column if not exists tracking_number  text,
  add column if not exists shipped_at       timestamptz,
  add column if not exists delivered_at     timestamptz,
  add column if not exists customer_name    text,
  add column if not exists customer_phone   text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'orders_fulfillment_status_check'
  ) then
    alter table orders
      add constraint orders_fulfillment_status_check
      check (fulfillment_status in ('unfulfilled', 'shipped', 'delivered'));
  end if;
end $$;

-- "To ship" queue for the admin Orders page + nav badge.
create index if not exists orders_to_ship_idx
  on orders (created_at)
  where fulfillment_status = 'unfulfilled';

-- Backfill names for orders placed before this migration (shipping jsonb holds
-- Stripe's shipping_details or customer_details; both carry "name"). Phones
-- weren't stored before, so older orders show "—" (still visible in Stripe).
update orders
   set customer_name = shipping ->> 'name'
 where customer_name is null
   and shipping ? 'name';

-- Note: refunded orders (payment_status 'refunded_oversell') stay 'unfulfilled'
-- but the app only queues orders whose payment_status is 'paid'.
