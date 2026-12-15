-- ============================================================================
-- QR labels, barcode scanning and in-store selling (Site v2 phase 4, RFID ph1).
--
--   * units.label_code — short human code printed under each unit's QR label
--                        ("SBX-7K3F9Q"); the QR itself encodes {site}/u/{id}
--   * units.location   — shelf / bin, set by "Move" in the staff unit actions
--   * product_gtins    — UPC/EAN/GTIN (normalized to 14 digits) -> product +
--                        size, so a box barcode scan finds the pairs
--   * in_store_sales   — every in-store sale: customer-scans-to-pay Stripe
--                        Checkout, Tap to Pay in the Stripe Dashboard app,
--                        or cash; optional receipt phone/email -> customer
--   * register_closeouts — the daily check: cash counted vs expected, Stripe
--                        charges vs sales logged in the admin
--   * record_in_store_sale()      — race-safe sale (staff, mark_sold)
--   * reserve_unit_hold_instore() — checkout hold for an in-store QR sale
--                                   (service_role; product may be unlisted)
--   * orders.fulfillment_method gains 'in_store' (QR checkout at the counter)
-- Idempotent.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Label codes + location
-- ---------------------------------------------------------------------------
create or replace function gen_label_code()
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  -- No 0/O/1/I/L: easy to read off a label and type.
  alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  code text := 'SBX-';
  i int;
begin
  for i in 1..6 loop
    code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
  end loop;
  return code;
end;
$$;

alter table units add column if not exists label_code text;
alter table units add column if not exists location text;

update units set label_code = gen_label_code() where label_code is null;
alter table units alter column label_code set default gen_label_code();
alter table units alter column label_code set not null;
create unique index if not exists units_label_code_key on units (label_code);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'units_location_len') then
    alter table units add constraint units_location_len check (location is null or length(location) <= 60);
  end if;
end $$;

-- Column-level SELECT on units is explicit since 0013.
grant select (label_code, location) on table units to authenticated;

-- ---------------------------------------------------------------------------
-- GTIN / UPC per product (+ size)
-- ---------------------------------------------------------------------------
create table if not exists product_gtins (
  gtin        text primary key check (gtin ~ '^\d{14}$'),
  product_id  uuid not null references products (id) on delete cascade,
  size        text check (size is null or length(size) <= 20),
  created_at  timestamptz not null default now(),
  created_by  uuid
);
create index if not exists product_gtins_product_idx on product_gtins (product_id);

alter table product_gtins enable row level security;
drop policy if exists product_gtins_staff_read on product_gtins;
create policy product_gtins_staff_read on product_gtins
  for select to authenticated using (is_staff());
drop policy if exists product_gtins_inventory_write on product_gtins;
create policy product_gtins_inventory_write on product_gtins
  for all to authenticated
  using (has_perm('manage_inventory')) with check (has_perm('manage_inventory'));
revoke all on table product_gtins from anon, authenticated;
grant select, insert, update, delete on table product_gtins to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Orders: in-store QR checkout is its own fulfillment method. The customer
-- is standing at the counter, so the order is handed over when it's paid; the
-- handover records the staff member who rang it up (no ID check required —
-- 3D Secure still applies over the threshold).
-- ---------------------------------------------------------------------------
alter table orders drop constraint if exists orders_fulfillment_method_check;
alter table orders
  add constraint orders_fulfillment_method_check
  check (fulfillment_method in ('ship', 'pickup', 'in_store'));

alter table orders drop constraint if exists orders_pickup_needs_id_check;
alter table orders
  add constraint orders_pickup_needs_id_check
  check (
    fulfillment_status <> 'picked_up'
    or (fulfillment_method = 'in_store' and picked_up_at is not null)
    or (pickup_id_matches is true and pickup_checked_by is not null and picked_up_at is not null)
  );

-- ---------------------------------------------------------------------------
-- In-store sales
-- ---------------------------------------------------------------------------
create table if not exists in_store_sales (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  business_date         date not null default shop_business_date(now()),
  unit_id               uuid references units (id) on delete set null,
  product_id            uuid references products (id) on delete set null,
  method                text not null check (method in ('qr_checkout', 'tap', 'cash')),
  price                 numeric(10,2) not null check (price >= 0),
  price_estimated       boolean not null default false,
  tax_amount            numeric(10,2) not null default 0 check (tax_amount >= 0),
  deposit_applied       numeric(10,2) not null default 0 check (deposit_applied >= 0),
  -- What was actually collected today (price + tax - deposit already paid).
  total                 numeric(10,2) not null check (total >= 0),
  stripe_payment_intent text,
  reference             text check (reference is null or length(reference) <= 120),
  order_id              uuid references orders (id) on delete set null,
  customer_id           uuid references customers (id) on delete set null,
  receipt_phone         text,
  receipt_email         text,
  receipt_sent_at       timestamptz,
  staff_id              uuid,
  hold_id               uuid,
  voided_at             timestamptz,
  voided_by             uuid,
  void_reason           text
);
create index if not exists in_store_sales_day_idx on in_store_sales (business_date desc);
create index if not exists in_store_sales_pi_idx on in_store_sales (stripe_payment_intent) where stripe_payment_intent is not null;
create unique index if not exists in_store_sales_order_key on in_store_sales (order_id) where order_id is not null;

alter table in_store_sales enable row level security;
drop policy if exists in_store_sales_staff_read on in_store_sales;
create policy in_store_sales_staff_read on in_store_sales
  for select to authenticated using (has_perm('mark_sold') or has_perm('view_financials'));
-- Customers see their own in-store purchases on their account page (the sale
-- was linked to their profile by phone or email at the register).
drop policy if exists in_store_sales_customer_read on in_store_sales;
create policy in_store_sales_customer_read on in_store_sales
  for select to authenticated
  using (voided_at is null
         and customer_id in (select c.id from customers c where c.user_id = auth.uid()));
-- Staff may only link a Stripe charge / void; inserts go through
-- record_in_store_sale() (SECURITY DEFINER) so the unit update is atomic.
drop policy if exists in_store_sales_staff_update on in_store_sales;
create policy in_store_sales_staff_update on in_store_sales
  for update to authenticated using (has_perm('mark_sold')) with check (has_perm('mark_sold'));
revoke all on table in_store_sales from anon, authenticated;
grant select on table in_store_sales to authenticated;
grant update (stripe_payment_intent, reference, receipt_sent_at) on table in_store_sales to authenticated;
grant select, insert, update, delete on table in_store_sales to service_role;

-- ---------------------------------------------------------------------------
-- Daily close-out
-- ---------------------------------------------------------------------------
create table if not exists register_closeouts (
  business_date         date primary key,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  opening_float         numeric(10,2) not null default 0 check (opening_float >= 0),
  cash_sales            numeric(10,2) not null default 0,
  expected_cash         numeric(10,2) not null default 0,
  counted_cash          numeric(10,2) check (counted_cash is null or counted_cash >= 0),
  card_sales            numeric(10,2) not null default 0,
  stripe_charges_total  numeric(10,2),
  unmatched             jsonb,
  notes                 text check (notes is null or length(notes) <= 2000),
  closed_by             uuid,
  closed_at             timestamptz
);
drop trigger if exists register_closeouts_updated_at on register_closeouts;
create trigger register_closeouts_updated_at
  before update on register_closeouts
  for each row execute function set_updated_at();

alter table register_closeouts enable row level security;
drop policy if exists register_closeouts_staff on register_closeouts;
create policy register_closeouts_staff on register_closeouts
  for all to authenticated
  using (has_perm('mark_sold') or has_perm('view_financials'))
  with check (has_perm('mark_sold'));
revoke all on table register_closeouts from anon, authenticated;
grant select, insert, update on table register_closeouts to authenticated;
grant select, insert, update, delete on table register_closeouts to service_role;

-- ---------------------------------------------------------------------------
-- record_in_store_sale: one atomic, race-safe in-store sale.
--   * Succeeds only if the unit is available, its online checkout hold has
--     lapsed, p_hold_id names its current hold (completing a paid hold), or
--     staff chose to override a live online hold (that buyer's payment is
--     then refunded automatically by the webhook — never oversold).
--   * API callers need mark_sold (checked inside, see 0007). The webhook
--     (service_role) uses it for customer-scans-to-pay checkouts.
-- Returns the sale id, or null if the unit couldn't be sold.
-- ---------------------------------------------------------------------------
create or replace function record_in_store_sale(
  p_unit_id               uuid,
  p_method                text,
  p_price                 numeric default null,
  p_tax                   numeric default 0,
  p_reference             text default null,
  p_customer_id           uuid default null,
  p_receipt_phone         text default null,
  p_receipt_email         text default null,
  p_override_online_hold  boolean default false,
  p_hold_id               uuid default null,
  p_deposit_applied       numeric default 0,
  p_order_id              uuid default null,
  p_payment_intent        text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_ask      numeric;
  v_product  uuid;
  v_price    numeric;
  v_tax      numeric := greatest(coalesce(p_tax, 0), 0);
  v_deposit  numeric := greatest(coalesce(p_deposit_applied, 0), 0);
  v_id       uuid;
  v_sale     uuid;
  v_staff    uuid := auth.uid();
begin
  if coalesce(auth.role(), '') = 'authenticated' and not has_perm('mark_sold') then
    raise exception 'Not allowed to mark items sold.' using errcode = '42501';
  end if;
  if p_method not in ('qr_checkout', 'tap', 'cash') then
    raise exception 'Unknown payment method: %', p_method using errcode = '22023';
  end if;
  -- Only the webhook records QR checkouts (they carry a Stripe payment).
  if coalesce(auth.role(), '') = 'authenticated' and p_method = 'qr_checkout' then
    raise exception 'QR checkouts are recorded when Stripe confirms payment.' using errcode = '42501';
  end if;

  select asking_price, product_id into v_ask, v_product from units where id = p_unit_id;
  if v_ask is null then
    return null;
  end if;
  v_price := coalesce(p_price, v_ask);
  if v_price < 0 then
    raise exception 'Price can''t be negative.' using errcode = '22023';
  end if;

  update units u
     set status = 'sold',
         sale_channel = 'in_store',
         sold_price = v_price,
         sold_price_estimated = (p_price is null),
         sold_at = now(),
         order_id = coalesce(p_order_id, u.order_id),
         buyer_id = coalesce(p_customer_id, u.buyer_id),
         reserved_until = null,
         hold_id = null
   where u.id = p_unit_id
     and (u.status = 'available'
          or (u.status = 'reserved'
              and (u.reserved_until < now()
                   or (p_hold_id is not null and u.hold_id = p_hold_id)
                   or p_override_online_hold)))
   returning u.id into v_id;

  if v_id is null then
    return null;
  end if;

  insert into in_store_sales (
    unit_id, product_id, method, price, price_estimated, tax_amount,
    deposit_applied, total, stripe_payment_intent, reference, order_id,
    customer_id, receipt_phone, receipt_email, staff_id, hold_id
  ) values (
    p_unit_id, v_product, p_method, v_price, (p_price is null), v_tax,
    v_deposit, greatest(v_price + v_tax - v_deposit, 0), p_payment_intent,
    nullif(btrim(coalesce(p_reference, '')), ''), p_order_id,
    p_customer_id, p_receipt_phone, p_receipt_email, v_staff, p_hold_id
  )
  returning id into v_sale;

  return v_sale;
end;
$$;

revoke all on function record_in_store_sale(uuid, text, numeric, numeric, text, uuid, text, text, boolean, uuid, numeric, uuid, text)
  from public, anon;
grant execute on function record_in_store_sale(uuid, text, numeric, numeric, text, uuid, text, text, boolean, uuid, numeric, uuid, text)
  to authenticated, service_role;

-- Void a sale logged by mistake: the pair goes back on sale. Staff with
-- mark_sold; QR checkouts (real Stripe payments) are refunded in Stripe, not
-- voided here.
create or replace function void_in_store_sale(p_sale_id uuid, p_reason text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_unit uuid;
begin
  if coalesce(auth.role(), '') = 'authenticated' and not has_perm('mark_sold') then
    raise exception 'Not allowed.' using errcode = '42501';
  end if;
  update in_store_sales
     set voided_at = now(), voided_by = auth.uid(), void_reason = left(coalesce(p_reason, ''), 300)
   where id = p_sale_id and voided_at is null and method <> 'qr_checkout'
   returning unit_id into v_unit;
  if not found then
    return false;
  end if;
  if v_unit is not null then
    update units
       set status = 'available', sale_channel = null, sold_price = null,
           sold_price_estimated = false, sold_at = null, buyer_id = null
     where id = v_unit and status = 'sold' and sale_channel = 'in_store';
  end if;
  return true;
end;
$$;
revoke all on function void_in_store_sale(uuid, text) from public, anon;
grant execute on function void_in_store_sale(uuid, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- reserve_unit_hold_instore: hold for a customer-scans-to-pay checkout at the
-- counter. Like reserve_unit_hold, but the product doesn't need to be listed
-- online (in-store-only stock) and Hunt List early access doesn't apply (the
-- customer is holding the pair). service_role only.
-- ---------------------------------------------------------------------------
create or replace function reserve_unit_hold_instore(p_unit_id uuid, p_minutes int default 15)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hold uuid := gen_random_uuid();
  v_minutes int := least(greatest(coalesce(p_minutes, 15), 1), 60);
  v_id uuid;
begin
  update units u
     set status = 'reserved',
         reserved_until = now() + make_interval(mins => v_minutes),
         hold_id = v_hold
   where u.id = p_unit_id
     and (u.status = 'available'
          or (u.status = 'reserved' and u.reserved_until < now()))
   returning u.id into v_id;
  return case when v_id is null then null else v_hold end;
end;
$$;
revoke all on function reserve_unit_hold_instore(uuid, int) from public, anon, authenticated;
grant execute on function reserve_unit_hold_instore(uuid, int) to service_role;
