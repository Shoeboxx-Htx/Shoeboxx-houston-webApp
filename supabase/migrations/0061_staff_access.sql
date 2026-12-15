-- ============================================================================
-- 0060 Staff access the owner fully controls + a simpler admin menu.
--
-- 1. New per-person flag `view_inventory` (Products list, Scan, RFID look-up).
--    Those pages used to be open to every staff account; now the owner can
--    turn them off per person. Everyone who is staff today keeps access, so
--    nothing changes until the owner edits someone on the Team page.
--    (Staff can still READ products/units at the database, as before: any
--    staff member opens a pair to sell it. Private columns stay revoked.)
--
-- 2. shop_settings.admin_hidden_pages: menu pages the owner switched off for
--    the whole shop (e.g. Deals if the shop doesn't run deals). Menu only, not
--    a security boundary: permissions still decide who can open a page. The
--    public view (explicit column list) does not project it.
--
-- 3. Pause a staff account. The owner can pause someone (day off, left the
--    shop) without deleting them: permissions.paused = true. The app also
--    bans the login (no new sessions); these helpers make the database stop
--    treating them as staff right away, even with a still-valid token.
--
-- Idempotent.
-- ============================================================================

update profiles
   set permissions = permissions || jsonb_build_object('view_inventory', true)
 where role = 'staff'
   and not (permissions ? 'view_inventory');

alter table shop_settings
  add column if not exists admin_hidden_pages text[] not null default '{}'::text[];

alter table shop_settings drop constraint if exists shop_settings_hidden_pages_len;
alter table shop_settings
  add constraint shop_settings_hidden_pages_len
  check (cardinality(admin_hidden_pages) <= 40);

create or replace function is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and (role = 'owner'
           or (role = 'staff' and not coalesce((permissions ->> 'paused')::boolean, false)))
  );
$$;

create or replace function has_perm(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and (role = 'owner'
           or (role = 'staff'
               and not coalesce((permissions ->> 'paused')::boolean, false)
               and coalesce((permissions ->> p)::boolean, false)))
  );
$$;
