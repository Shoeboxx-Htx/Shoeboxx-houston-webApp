-- ============================================================================
-- Shoeboxx Houston — schema, RLS, and race-safe inventory functions
-- Model: products (catalog entry) 1..* units (each physical item is a row).
-- Security posture: RLS denies by default. Anon reads ONLY through public
-- views that never expose cost_basis or sold_price. Admin = any authenticated
-- user (auth is admin-only). service_role bypasses RLS for webhook writes.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums (mirror src/lib/constants.ts)
-- ---------------------------------------------------------------------------
create type category as enum ('sneakers', 'apparel', 'accessories');
create type product_status as enum ('draft', 'live', 'archived');
create type unit_status as enum ('available', 'reserved', 'sold', 'removed');
create type sale_channel as enum ('online', 'in_store');
create type condition_grade as enum ('DS', 'VNDS', '9/10', '8/10');

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- products — the catalog entry
-- ---------------------------------------------------------------------------
create table products (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  brand         text not null,
  model         text not null,
  colorway      text,
  category      category not null default 'sneakers',
  style_code    text,
  retail_price  numeric(10,2),
  description   text,
  tags          text[] not null default '{}',
  slug          text not null unique,
  hero_images   text[] not null default '{}',
  status        product_status not null default 'draft',
  featured      boolean not null default false
);

create index products_status_idx   on products (status);
create index products_brand_idx     on products (lower(brand));
create index products_category_idx  on products (category);
create index products_featured_idx  on products (featured) where featured;

create trigger products_updated_at
  before update on products
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- orders — one online order == one unit (declared before units for the FK)
-- ---------------------------------------------------------------------------
create table orders (
  id                     uuid primary key default gen_random_uuid(),
  created_at             timestamptz not null default now(),
  stripe_session_id      text unique,
  stripe_payment_intent  text,
  unit_id                uuid,
  customer_email         text,
  amount                 numeric(10,2),
  currency               text not null default 'usd',
  payment_status         text,
  shipping               jsonb
);

create index orders_created_idx on orders (created_at desc);

-- ---------------------------------------------------------------------------
-- units — the heart of the system; each physical item is its own row
-- ---------------------------------------------------------------------------
create table units (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  product_id            uuid not null references products (id) on delete cascade,
  size                  text not null,
  condition_grade       condition_grade not null,
  condition_notes       text,
  unit_photos           text[] not null default '{}',
  asking_price          numeric(10,2) not null,
  cost_basis            numeric(10,2),                 -- PRIVATE: never in a public view
  acquired_at           date not null default current_date,
  status                unit_status not null default 'available',
  reserved_until        timestamptz,
  sale_channel          sale_channel,
  sold_price            numeric(10,2),                 -- PRIVATE: never displayed publicly
  sold_price_estimated  boolean not null default false,
  sold_at               timestamptz,
  order_id              uuid references orders (id) on delete set null,
  -- Used grades must carry condition notes (transparency = the trust engine).
  constraint used_units_need_notes check (
    condition_grade = 'DS'
    or (condition_notes is not null and length(btrim(condition_notes)) > 0)
  )
);

alter table orders
  add constraint orders_unit_fk foreign key (unit_id)
  references units (id) on delete set null;

create index units_product_idx        on units (product_id);
create index units_status_idx         on units (status);
create index units_reserved_until_idx on units (reserved_until) where status = 'reserved';
create index units_available_idx      on units (product_id) where status = 'available';

create trigger units_updated_at
  before update on units
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- waitlist_entries — demand capture / sourcing signal
-- ---------------------------------------------------------------------------
create table waitlist_entries (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  email       text not null,
  product_id  uuid not null references products (id) on delete cascade,
  size        text,                                    -- null = any size
  notified_at timestamptz
);

create index waitlist_product_idx on waitlist_entries (product_id);
create index waitlist_open_idx     on waitlist_entries (product_id) where notified_at is null;

-- ============================================================================
-- Row Level Security — deny by default, then grant precisely
-- ============================================================================
alter table products         enable row level security;
alter table units            enable row level security;
alter table orders           enable row level security;
alter table waitlist_entries enable row level security;

-- Admin (any authenticated user) has full control over everything.
create policy admin_all_products on products
  for all to authenticated using (true) with check (true);
create policy admin_all_units on units
  for all to authenticated using (true) with check (true);
create policy admin_all_orders on orders
  for all to authenticated using (true) with check (true);
create policy admin_all_waitlist on waitlist_entries
  for all to authenticated using (true) with check (true);

-- Public may JOIN the waitlist (insert only) — no read of others' entries.
create policy anon_insert_waitlist on waitlist_entries
  for insert to anon with check (true);

-- NOTE: anon gets NO select policy on any base table, so cost_basis and
-- sold_price are unreachable by the public role. All public reads go through
-- the views below.

-- ============================================================================
-- Public views — the vetted public API. Owned by postgres (security definer
-- semantics) so they can read base tables, but they only ever project safe
-- columns and only for live/archived products.
-- ============================================================================
create view products_public as
  select id, created_at, brand, model, colorway, category, style_code,
         retail_price, description, tags, slug, hero_images, status, featured
  from products
  where status in ('live', 'archived');

create view units_public as
  select u.id, u.created_at, u.product_id, u.size, u.condition_grade,
         u.condition_notes, u.unit_photos, u.asking_price, u.status,
         u.acquired_at
  from units u
  join products p on p.id = u.product_id
  where p.status in ('live', 'archived')
    and u.status <> 'removed';

grant select on products_public to anon, authenticated;
grant select on units_public    to anon, authenticated;

-- ============================================================================
-- Race-safe inventory primitives (SECURITY DEFINER, pinned search_path)
-- ============================================================================

-- Atomically reserve a unit for an in-flight checkout. Succeeds only if the
-- unit is available OR its prior reservation has expired (lazy release), and
-- its product is live. Concurrent racers match zero rows and get false back.
create or replace function reserve_unit(p_unit_id uuid, p_minutes int default 15)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  update units u
     set status = 'reserved',
         reserved_until = now() + make_interval(mins => p_minutes)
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

-- Confirm an online sale from the Stripe webhook. reserved -> sold, atomic.
-- Returns false if the unit is no longer reserved (e.g. reservation expired).
create or replace function confirm_unit_sale(
  p_unit_id uuid,
  p_sold_price numeric,
  p_order_id uuid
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
         reserved_until = null
   where u.id = p_unit_id
     and u.status = 'reserved'
   returning u.id into v_id;

  return v_id is not null;
end;
$$;

-- Admin marks a unit sold in-store. If price omitted, fall back to the asking
-- price and flag the revenue as estimated (analytics distinguish the two).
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

-- Release any expired reservations back to available. Called lazily from the
-- webhook and (optionally) a low-frequency cron. Returns the count released.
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
     set status = 'available',
         reserved_until = null
   where status = 'reserved'
     and reserved_until < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function reserve_unit(uuid, int) from public;
revoke all on function confirm_unit_sale(uuid, numeric, uuid) from public;
revoke all on function mark_unit_sold_instore(uuid, numeric) from public;
revoke all on function release_expired_reservations() from public;

grant execute on function reserve_unit(uuid, int) to anon, authenticated;
grant execute on function confirm_unit_sale(uuid, numeric, uuid) to service_role;
grant execute on function mark_unit_sold_instore(uuid, numeric) to authenticated;
grant execute on function release_expired_reservations() to service_role, authenticated;
