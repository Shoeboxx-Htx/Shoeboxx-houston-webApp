-- ============================================================================
-- In-store pickup (always offered) + calculated shipping.
--
--   * fulfillment_method — 'ship' | 'pickup' (mirrors FULFILLMENT_METHODS)
--   * fulfillment_status — adds 'ready_for_pickup' and 'picked_up'
--   * shipping_service   — the carrier service the buyer chose and paid for
--                          ({ token, carrier, service, speed, days, amount,
--                          signature, quoted_to }), so staff buy that label
--   * address_changed    — the buyer changed the address in Stripe after the
--                          rate was quoted: re-check postage before shipping
--   * pickup_*           — ready/handed-over times and the photo-ID check
--                          (Payments & Fraud plan: card-not-present pickups
--                          need ID matching the cardholder, logged)
-- Written by the webhook (service_role) and by staff with manage_orders.
-- Idempotent.
-- ============================================================================

alter table orders
  add column if not exists fulfillment_method   text not null default 'ship',
  add column if not exists shipping_service     jsonb,
  add column if not exists address_changed      boolean not null default false,
  add column if not exists ready_at             timestamptz,
  add column if not exists picked_up_at         timestamptz,
  -- Plain uuid (no FK): the audit record must survive a staff account being deleted.
  add column if not exists pickup_checked_by    uuid,
  add column if not exists pickup_id_name       text,
  add column if not exists pickup_id_matches    boolean,
  add column if not exists pickup_note          text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_fulfillment_method_check') then
    alter table orders
      add constraint orders_fulfillment_method_check
      check (fulfillment_method in ('ship', 'pickup'));
  end if;
end $$;

alter table orders drop constraint if exists orders_fulfillment_status_check;
alter table orders
  add constraint orders_fulfillment_status_check
  check (fulfillment_status in ('unfulfilled', 'shipped', 'delivered', 'ready_for_pickup', 'picked_up'));

-- A pickup can't be marked handed over without a logged ID check.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_pickup_needs_id_check') then
    alter table orders
      add constraint orders_pickup_needs_id_check
      check (
        fulfillment_status <> 'picked_up'
        or (pickup_id_matches is true and pickup_checked_by is not null and picked_up_at is not null)
      );
  end if;
end $$;

create index if not exists orders_pickup_queue_idx
  on orders (created_at)
  where fulfillment_method = 'pickup' and fulfillment_status in ('unfulfilled', 'ready_for_pickup');
