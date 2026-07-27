-- ============================================================================
-- Customer accounts + order tracking, pre-orders (paid, in-store pickup),
-- and the deals board.
-- ============================================================================

-- ---- Customer <-> order linkage --------------------------------------------
alter table orders add column customer_id uuid references auth.users (id) on delete set null;
create index orders_customer_idx on orders (customer_id);

-- Customers can read their own orders (staff already have full access).
create policy orders_customer_read on orders
  for select to authenticated using (customer_id = auth.uid());

-- ---- Pre-orders / upcoming drops -------------------------------------------
create type release_status as enum ('upcoming', 'open', 'closed');

create table releases (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  brand        text not null,
  model        text not null,
  colorway     text,
  description  text,
  image_url    text,
  release_date date,
  price        numeric(10,2) not null,
  sizes        text[] not null default '{}',
  status       release_status not null default 'open',
  slug         text not null unique
);
create index releases_status_idx on releases (status);
create trigger releases_updated_at
  before update on releases for each row execute function set_updated_at();

create table preorders (
  id                    uuid primary key default gen_random_uuid(),
  created_at            timestamptz not null default now(),
  release_id            uuid references releases (id) on delete set null,
  customer_id           uuid references auth.users (id) on delete set null,
  customer_email        text,
  size                  text,
  amount                numeric(10,2),
  phone                 text,
  stripe_session_id     text unique,
  stripe_payment_intent text,
  status                text not null default 'paid'
);
create index preorders_release_idx on preorders (release_id);
create index preorders_customer_idx on preorders (customer_id);

alter table releases  enable row level security;
alter table preorders enable row level security;

create policy staff_all_releases on releases
  for all to authenticated using (is_staff()) with check (is_staff());
create policy staff_all_preorders on preorders
  for all to authenticated using (is_staff()) with check (is_staff());
create policy preorders_customer_read on preorders
  for select to authenticated using (customer_id = auth.uid());

-- Public read of live drops (never the closed ones).
create view releases_public as
  select id, created_at, brand, model, colorway, description, image_url,
         release_date, price, sizes, status, slug
  from releases
  where status in ('upcoming', 'open');
grant select on releases_public to anon, authenticated;

-- ---- Deals board -----------------------------------------------------------
create table deals (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  title          text not null,
  brand          text,
  size           text,
  price          numeric(10,2) not null,
  original_price numeric(10,2),
  image_url      text,
  note           text,
  active         boolean not null default true,
  sold           boolean not null default false
);
create index deals_active_idx on deals (created_at desc) where active;

alter table deals enable row level security;
create policy staff_all_deals on deals
  for all to authenticated using (is_staff()) with check (is_staff());

create view deals_public as
  select id, created_at, title, brand, size, price, original_price, image_url, note, sold
  from deals
  where active = true;
grant select on deals_public to anon, authenticated;
