-- ============================================================================
-- Roles & per-person permissions. Converts the DB off "any authenticated user
-- is a full admin" to role-based access, so customer logins are safe.
--   owner    — full control incl. managing accounts (all permissions implied)
--   staff    — access gated by per-person permissions (jsonb flags)
--   customer — no access to inventory tables; reads public views + own orders
-- ============================================================================

create type app_role as enum ('owner', 'staff', 'customer');

create table profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text,
  full_name   text,
  role        app_role not null default 'customer',
  permissions jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

alter table profiles enable row level security;

-- ---- role helpers (SECURITY DEFINER so RLS policies can call them) ----
create or replace function is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid() and role in ('owner', 'staff')
  );
$$;

create or replace function is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'owner');
$$;

-- Owner has every permission; staff must have the flag set true.
create or replace function has_perm(p text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles
    where id = auth.uid()
      and (role = 'owner'
           or (role = 'staff' and coalesce((permissions ->> p)::boolean, false)))
  );
$$;

grant execute on function is_staff() to anon, authenticated;
grant execute on function is_owner() to anon, authenticated;
grant execute on function has_perm(text) to anon, authenticated;

-- ---- profiles RLS ----
-- Everyone can read their own profile; staff can read all (Team page).
create policy profiles_read on profiles
  for select to authenticated using (id = auth.uid() or is_staff());
-- Only the owner creates/updates/deletes staff profiles.
create policy profiles_owner_write on profiles
  for all to authenticated using (is_owner()) with check (is_owner());

-- New auth signups get a customer profile automatically.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, role)
  values (new.id, new.email, 'customer')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ============================================================================
-- Refactor base-table access: "any authenticated" -> "is_staff()".
-- (Policies created in earlier migrations are replaced here.)
-- ============================================================================
drop policy if exists admin_all_products on products;
drop policy if exists admin_all_units on units;
drop policy if exists admin_all_orders on orders;
drop policy if exists admin_all_waitlist on waitlist_entries;
drop policy if exists admin_all_subscribers on drop_subscribers;
drop policy if exists admin_all_inquiries on inquiries;

create policy staff_all_products on products
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_units on units
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_orders on orders
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_waitlist on waitlist_entries
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_subscribers on drop_subscribers
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_inquiries on inquiries
  for all to authenticated using (is_staff()) with check (is_staff());
