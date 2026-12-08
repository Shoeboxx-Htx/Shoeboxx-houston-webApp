-- ============================================================================
-- Security hardening for the SECURITY DEFINER inventory functions.
--
-- 0004 moved table access from "any authenticated user" to is_staff(), but the
-- SECURITY DEFINER functions from 0001 bypass RLS and were still callable by
-- roles that customers (public signup) and the public (anon key) hold:
--
--   * mark_unit_sold_instore — any signed-in customer could mark any unit sold.
--   * reserve_unit           — anyone with the public anon key could hold any
--                              unit, for a caller-chosen number of minutes.
--
-- Fixes:
--   * mark_unit_sold_instore checks has_perm('mark_sold') for API callers.
--   * reserve_unit is server-only (service_role) and the hold is capped.
--   * release_expired_reservations is server-only (webhook + cron).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- reserve_unit: clamp the hold to 1..60 minutes, and only the server
-- (checkout action, via service_role) may call it.
-- ---------------------------------------------------------------------------
create or replace function reserve_unit(p_unit_id uuid, p_minutes int default 30)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_minutes int := least(greatest(coalesce(p_minutes, 30), 1), 60);
begin
  update units u
     set status = 'reserved',
         reserved_until = now() + make_interval(mins => v_minutes)
   where u.id = p_unit_id
     and (u.status = 'available'
          or (u.status = 'reserved' and u.reserved_until < now()))
     and exists (
       select 1 from products p
        where p.id = u.product_id and p.status = 'live'
     )
   returning u.id into v_id;

  return v_id is not null;
end;
$$;

revoke all on function reserve_unit(uuid, int) from public, anon, authenticated;
grant execute on function reserve_unit(uuid, int) to service_role;

-- ---------------------------------------------------------------------------
-- mark_unit_sold_instore: API callers (JWT role 'authenticated') must be owner
-- or staff with the mark_sold permission. Direct DB connections (migrations,
-- tests, SQL editor) and service_role carry no 'authenticated' JWT and are
-- unaffected. anon has no execute grant at all.
-- ---------------------------------------------------------------------------
create or replace function mark_unit_sold_instore(
  p_unit_id uuid,
  p_sold_price numeric default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_ask numeric;
begin
  if coalesce(auth.role(), '') = 'authenticated' and not has_perm('mark_sold') then
    raise exception 'Not allowed to mark items sold.'
      using errcode = '42501';
  end if;

  select asking_price into v_ask from units where id = p_unit_id;
  if v_ask is null then
    return false;
  end if;

  update units u
     set status = 'sold',
         sale_channel = 'in_store',
         sold_price = coalesce(p_sold_price, v_ask),
         sold_price_estimated = (p_sold_price is null),
         sold_at = now(),
         reserved_until = null
   where u.id = p_unit_id
     and u.status in ('available', 'reserved')
   returning u.id into v_id;

  return v_id is not null;
end;
$$;

revoke all on function mark_unit_sold_instore(uuid, numeric) from public, anon;
grant execute on function mark_unit_sold_instore(uuid, numeric) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- release_expired_reservations: only the webhook and cron (service_role).
-- ---------------------------------------------------------------------------
revoke all on function release_expired_reservations() from public, anon, authenticated;
grant execute on function release_expired_reservations() to service_role;

-- confirm_unit_sale was already service_role-only; restate defensively.
revoke all on function confirm_unit_sale(uuid, numeric, uuid) from public, anon, authenticated;
grant execute on function confirm_unit_sale(uuid, numeric, uuid) to service_role;
