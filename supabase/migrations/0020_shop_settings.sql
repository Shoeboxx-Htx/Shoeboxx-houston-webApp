-- ============================================================================
-- Shop settings in one place (one deployment per client).
--
-- A single row (id = 1) holds everything that changes from one shop to the
-- next: name, contact, street address, hours, pickup promise, branding, sales
-- tax rate and paid-hold rules. The owner edits it at /admin/settings; the app
-- reads it through shop_settings_public (cached) and falls back to the
-- defaults in src/lib/shop-settings.ts if the row is missing.
--
-- Nothing here is private, so the public view projects every column except
-- who last edited it. Only the owner can write. Idempotent.
-- ============================================================================

create table if not exists shop_settings (
  id                smallint primary key default 1 check (id = 1),
  updated_at        timestamptz not null default now(),
  updated_by        uuid,
  -- Identity + branding
  name              text not null default 'Shoeboxx Houston' check (length(btrim(name)) between 1 and 80),
  short_name        text not null default 'Shoeboxx' check (length(btrim(short_name)) between 1 and 40),
  tagline           text check (tagline is null or length(tagline) <= 200),
  city_label        text not null default 'Houston, TX' check (length(city_label) <= 80),
  email             text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone             text check (phone is null or length(phone) <= 30),
  instagram_url     text check (instagram_url is null or instagram_url ~* '^https://'),
  instagram_handle  text check (instagram_handle is null or length(instagram_handle) <= 40),
  logo_url          text check (logo_url is null or logo_url ~* '^https://'),
  -- Store address (pickup + ship-from for live rates)
  street1           text not null default '' check (length(street1) <= 120),
  street2           text not null default '' check (length(street2) <= 120),
  city              text not null default 'Houston' check (length(city) <= 80),
  state             text not null default 'TX' check (state ~ '^[A-Z]{2}$'),
  zip               text not null default '' check (zip = '' or zip ~ '^\d{5}(-\d{4})?$'),
  country           text not null default 'US' check (country ~ '^[A-Z]{2}$'),
  hours             text not null default '' check (length(hours) <= 300),
  timezone          text not null default 'America/Chicago' check (length(timezone) <= 60),
  -- Pickup
  pickup_promise    text not null default 'Usually ready same day' check (length(pickup_promise) <= 140),
  pickup_hold_days  int  not null default 14 check (pickup_hold_days between 1 and 90),
  -- In-store selling
  sales_tax_rate    numeric(6,4) not null default 0.0825 check (sales_tax_rate between 0 and 0.2),
  -- Paid holds (deposit to hold a pair, applied to the price at pickup)
  holds_enabled     boolean not null default false,
  hold_deposit_usd  numeric(10,2) not null default 25 check (hold_deposit_usd between 1 and 1000),
  hold_hours        int not null default 24 check (hold_hours between 1 and 72)
);

insert into shop_settings (id) values (1) on conflict (id) do nothing;

drop trigger if exists shop_settings_updated_at on shop_settings;
create trigger shop_settings_updated_at
  before update on shop_settings
  for each row execute function set_updated_at();

-- Time zone must be one Postgres knows (used for the store's business day).
create or replace function shop_settings_check_tz()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform now() at time zone new.timezone;
  return new;
exception when others then
  raise exception 'Unknown time zone: %', new.timezone using errcode = '22023';
end;
$$;
drop trigger if exists shop_settings_tz on shop_settings;
create trigger shop_settings_tz
  before insert or update of timezone on shop_settings
  for each row execute function shop_settings_check_tz();

alter table shop_settings enable row level security;

drop policy if exists shop_settings_staff_read on shop_settings;
create policy shop_settings_staff_read on shop_settings
  for select to authenticated using (is_staff());

drop policy if exists shop_settings_owner_write on shop_settings;
create policy shop_settings_owner_write on shop_settings
  for update to authenticated using (is_owner()) with check (is_owner());

revoke all on table shop_settings from anon, authenticated;
grant select, update on table shop_settings to authenticated;
grant select, insert, update on table shop_settings to service_role;

-- Public read: everything except who edited it.
drop view if exists shop_settings_public;
create view shop_settings_public as
  select id, updated_at, name, short_name, tagline, city_label, email, phone,
         instagram_url, instagram_handle, logo_url, street1, street2, city,
         state, zip, country, hours, timezone, pickup_promise, pickup_hold_days,
         sales_tax_rate, holds_enabled, hold_deposit_usd, hold_hours
  from shop_settings
  where id = 1;

revoke all on table shop_settings_public from anon, authenticated;
grant select on table shop_settings_public to anon, authenticated, service_role;

-- The store's calendar day for a timestamp (reconciliation, daily reports).
create or replace function shop_business_date(p_at timestamptz default now())
returns date
language sql
stable
set search_path = public
as $$
  select (p_at at time zone coalesce(
    (select timezone from shop_settings where id = 1), 'America/Chicago'))::date;
$$;
grant execute on function shop_business_date(timestamptz) to authenticated, service_role;
