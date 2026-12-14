-- ============================================================================
-- Launch blockers (audit, Dec 2026).
--
-- 1. Sold prices leaked: units_public returned SOLD units with their
--    asking_price (== the sold price for online sales), and the product page
--    shipped them to the browser. The view now projects a price only for
--    AVAILABLE units, and no longer exposes acquired_at (how long stock sat).
--
-- 2. Hold-release race: the checkout.session.expired webhook (and the checkout
--    action's error path) released ANY reserved unit, so a late "expired" event
--    for buyer A could free the hold buyer B placed afterwards. Every hold now
--    carries a random hold_id; release/confirm only act on the matching hold.
--
-- 3. Staff permissions were app-only: RLS gave every staff member full access
--    to every table, so staff without "view_financials" could read cost_basis /
--    sold_price straight from the Supabase API. Now:
--      * cost_basis / sold_price are not selectable by `authenticated` at all;
--        staff with view_financials read them through units_financials.
--      * a trigger stops anyone without view_financials writing cost_basis,
--        and stops direct API writes of sold_price (set only by the sale
--        functions).
--      * each admin area's tables require that area's permission.
-- Idempotent: safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Public units view: price only while available.
-- ---------------------------------------------------------------------------
drop view if exists units_public;
create view units_public as
  select u.id, u.created_at, u.product_id, u.size, u.condition_grade,
         u.condition_notes, u.unit_photos,
         case when u.status = 'available' then u.asking_price end as asking_price,
         u.status
  from units u
  join products p on p.id = u.product_id
  where p.status in ('live', 'archived')
    and u.status <> 'removed';

revoke all on table units_public from anon, authenticated;
grant select on table units_public to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Hold tokens.
-- ---------------------------------------------------------------------------
alter table units add column if not exists hold_id uuid;

-- Reserve a unit and return the hold's token (null if it couldn't be held).
create or replace function reserve_unit_hold(p_unit_id uuid, p_minutes int default 30)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_hold uuid := gen_random_uuid();
  v_minutes int := least(greatest(coalesce(p_minutes, 30), 1), 60);
  v_id uuid;
begin
  update units u
     set status = 'reserved',
         reserved_until = now() + make_interval(mins => v_minutes),
         hold_id = v_hold
   where u.id = p_unit_id
     and (u.status = 'available'
          or (u.status = 'reserved' and u.reserved_until < now()))
     and exists (
       select 1 from products p
        where p.id = u.product_id and p.status = 'live'
     )
   returning u.id into v_id;

  return case when v_id is null then null else v_hold end;
end;
$$;

-- Release a hold, but only if it is still THIS hold.
create or replace function release_unit_hold(p_unit_id uuid, p_hold_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update units
     set status = 'available', reserved_until = null, hold_id = null
   where id = p_unit_id
     and status = 'reserved'
     and hold_id = p_hold_id
   returning id into v_id;
  return v_id is not null;
end;
$$;

-- Confirm an online sale for a specific hold. Succeeds if the unit is still
-- held by this hold, or if the hold lapsed and nobody else has taken the unit
-- (still 'available') — the buyer paid, so they get it. Anything else (another
-- buyer's hold, sold in store, removed) returns false and the webhook refunds.
create or replace function confirm_unit_sale_hold(
  p_unit_id uuid,
  p_sold_price numeric,
  p_order_id uuid,
  p_hold_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update units u
     set status = 'sold',
         sale_channel = 'online',
         sold_price = p_sold_price,
         sold_price_estimated = false,
         sold_at = now(),
         order_id = p_order_id,
         reserved_until = null,
         hold_id = null
   where u.id = p_unit_id
     and ((u.status = 'reserved' and u.hold_id = p_hold_id)
          or u.status = 'available')
   returning u.id into v_id;

  return v_id is not null;
end;
$$;

create or replace function release_expired_reservations()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  update units
     set status = 'available', reserved_until = null, hold_id = null
   where status = 'reserved'
     and reserved_until < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function reserve_unit_hold(uuid, int) from public, anon, authenticated;
revoke all on function release_unit_hold(uuid, uuid) from public, anon, authenticated;
revoke all on function confirm_unit_sale_hold(uuid, numeric, uuid, uuid) from public, anon, authenticated;
revoke all on function release_expired_reservations() from public, anon, authenticated;
grant execute on function reserve_unit_hold(uuid, int) to service_role;
grant execute on function release_unit_hold(uuid, uuid) to service_role;
grant execute on function confirm_unit_sale_hold(uuid, numeric, uuid, uuid) to service_role;
grant execute on function release_expired_reservations() to service_role;

-- ---------------------------------------------------------------------------
-- 3a. Private unit columns: not selectable by API users.
-- Column-level SELECT for everything except cost_basis / sold_price. (RLS
-- still limits rows to staff; customers see no unit rows at all.)
-- ---------------------------------------------------------------------------
revoke select on table units from authenticated;
grant select (
  id, created_at, updated_at, product_id, size, condition_grade,
  condition_notes, unit_photos, asking_price, acquired_at, status,
  reserved_until, sale_channel, sold_price_estimated, sold_at, order_id, hold_id
) on table units to authenticated;

-- Staff with view_financials read private prices here. Owned by the migration
-- role (bypasses RLS and column grants), so the WHERE clause IS the gate;
-- security_barrier stops caller filters from running before it.
drop view if exists units_financials;
create view units_financials with (security_barrier = true) as
  select u.id as unit_id, u.product_id, u.cost_basis, u.sold_price
  from units u
  where has_perm('view_financials');

revoke all on table units_financials from anon, authenticated;
grant select on table units_financials to authenticated, service_role;

-- Writes: API users without view_financials can't set cost; nobody sets
-- sold_price directly through the API (only the SECURITY DEFINER sale
-- functions do, and they run as the function owner, not `authenticated`).
create or replace function guard_unit_private_columns()
returns trigger
language plpgsql
-- SECURITY INVOKER on purpose: current_user must be the caller's role.
set search_path = public
as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.sold_price := null;
      if not has_perm('view_financials') then
        new.cost_basis := null;
      end if;
    else
      new.sold_price := old.sold_price;
      if not has_perm('view_financials') then
        new.cost_basis := old.cost_basis;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists units_guard_private on units;
create trigger units_guard_private
  before insert or update on units
  for each row execute function guard_unit_private_columns();

-- ---------------------------------------------------------------------------
-- 3b. Per-area permissions in RLS (matching the admin pages' gates).
-- Staff can still READ products/units (any staff opens a product to mark it
-- sold); writing them needs manage_inventory.
-- ---------------------------------------------------------------------------
drop policy if exists staff_all_products on products;
drop policy if exists staff_read_products on products;
drop policy if exists inventory_write_products on products;
create policy staff_read_products on products
  for select to authenticated using (is_staff());
create policy inventory_write_products on products
  for all to authenticated
  using (has_perm('manage_inventory')) with check (has_perm('manage_inventory'));

drop policy if exists staff_all_units on units;
drop policy if exists staff_read_units on units;
drop policy if exists inventory_write_units on units;
create policy staff_read_units on units
  for select to authenticated using (is_staff());
create policy inventory_write_units on units
  for all to authenticated
  using (has_perm('manage_inventory')) with check (has_perm('manage_inventory'));

drop policy if exists staff_all_orders on orders;
drop policy if exists orders_staff on orders;
create policy orders_staff on orders
  for all to authenticated
  using (has_perm('manage_orders')) with check (has_perm('manage_orders'));

drop policy if exists staff_all_inquiries on inquiries;
drop policy if exists inquiries_staff on inquiries;
create policy inquiries_staff on inquiries
  for all to authenticated
  using (has_perm('manage_inquiries')) with check (has_perm('manage_inquiries'));

drop policy if exists staff_all_releases on releases;
drop policy if exists releases_staff on releases;
create policy releases_staff on releases
  for all to authenticated
  using (has_perm('manage_preorders')) with check (has_perm('manage_preorders'));

drop policy if exists staff_all_preorders on preorders;
drop policy if exists preorders_staff on preorders;
create policy preorders_staff on preorders
  for all to authenticated
  using (has_perm('manage_preorders')) with check (has_perm('manage_preorders'));

drop policy if exists staff_all_deals on deals;
drop policy if exists deals_staff on deals;
create policy deals_staff on deals
  for all to authenticated
  using (has_perm('manage_deals')) with check (has_perm('manage_deals'));

drop policy if exists staff_all_email_lists on email_lists;
drop policy if exists email_lists_staff on email_lists;
create policy email_lists_staff on email_lists
  for all to authenticated
  using (has_perm('manage_email')) with check (has_perm('manage_email'));

drop policy if exists staff_all_email_members on email_list_members;
drop policy if exists email_members_staff on email_list_members;
create policy email_members_staff on email_list_members
  for all to authenticated
  using (has_perm('manage_email')) with check (has_perm('manage_email'));

drop policy if exists staff_all_email_campaigns on email_campaigns;
drop policy if exists email_campaigns_staff on email_campaigns;
create policy email_campaigns_staff on email_campaigns
  for all to authenticated
  using (has_perm('manage_email')) with check (has_perm('manage_email'));

drop policy if exists staff_all_subscribers on drop_subscribers;
drop policy if exists subscribers_staff on drop_subscribers;
create policy subscribers_staff on drop_subscribers
  for all to authenticated
  using (has_perm('manage_email')) with check (has_perm('manage_email'));

-- waitlist_entries stays is_staff(): adding a unit (manage_inventory) alerts
-- the waitlist, and the Waitlist page is gated by manage_orders.

-- ---------------------------------------------------------------------------
-- 4. Customers can read the item behind their OWN orders / pre-orders, so the
-- account page can show what they bought (it joined tables customers had no
-- access to, so items showed as a bare "Item"). Column grants above still hide
-- cost_basis / sold_price.
-- ---------------------------------------------------------------------------
drop policy if exists units_customer_read on units;
create policy units_customer_read on units
  for select to authenticated
  using (exists (
    select 1 from orders o
     where o.unit_id = units.id and o.customer_id = auth.uid()
  ));

drop policy if exists products_customer_read on products;
create policy products_customer_read on products
  for select to authenticated
  using (exists (
    select 1 from units u join orders o on o.unit_id = u.id
     where u.product_id = products.id and o.customer_id = auth.uid()
  ));

drop policy if exists releases_customer_read on releases;
create policy releases_customer_read on releases
  for select to authenticated
  using (exists (
    select 1 from preorders p
     where p.release_id = releases.id and p.customer_id = auth.uid()
  ));
