-- ============================================================================
-- Hunt List (Site v2 plan, "Waitlist (Hunt List)").
--
-- The waitlist becomes the Hunt List: a person + a style (product) + a size,
-- with the condition they'll take and the most they'd pay. When a matching
-- pair is listed, every match gets a private early-access link for ~30
-- minutes; during that window the pair is hidden from the public site and can
-- only be bought through those links. First to pay wins (the normal hold
-- logic handles two buyers at once). After the window it goes public.
--
--   * waitlist_entries   + customer_id, condition_pref, max_price, source,
--                          status, expires_at (90 days, renewal email),
--                          query (for "we don't have it" searches)
--   * hunt_offers        — one private link per match (only the hash of the
--                          token is stored)
--   * units.early_access_until — while in the future, the pair is hidden from
--                          units_public and reserve_unit_hold only accepts a
--                          buyer holding a live offer for it
-- Joining now goes through the server (Zod + throttle), so anon loses its
-- direct INSERT on waitlist_entries.
-- Idempotent.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- waitlist_entries -> Hunt List entries
-- ---------------------------------------------------------------------------
alter table waitlist_entries
  add column if not exists customer_id     uuid references customers (id) on delete cascade,
  add column if not exists condition_pref  text not null default 'any',
  add column if not exists max_price       numeric(10,2),
  add column if not exists source          text not null default 'product_page',
  add column if not exists status          text not null default 'open',
  add column if not exists expires_at      timestamptz,
  add column if not exists renewal_sent_at timestamptz,
  add column if not exists last_offered_at timestamptz,
  add column if not exists query           text,
  add column if not exists updated_at      timestamptz not null default now();

alter table waitlist_entries alter column product_id drop not null;
alter table waitlist_entries alter column email drop not null;
alter table waitlist_entries alter column expires_at set default now() + interval '90 days';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'waitlist_condition_pref_check') then
    alter table waitlist_entries add constraint waitlist_condition_pref_check
      check (condition_pref in ('new', 'used', 'any'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'waitlist_source_check') then
    alter table waitlist_entries add constraint waitlist_source_check
      check (source in ('product_page', 'sold_page', 'search', 'swipe', 'account', 'manual', 'legacy'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'waitlist_status_check') then
    alter table waitlist_entries add constraint waitlist_status_check
      check (status in ('open', 'fulfilled', 'expired', 'cancelled'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'waitlist_target_check') then
    alter table waitlist_entries add constraint waitlist_target_check
      check (product_id is not null or (query is not null and length(btrim(query)) between 2 and 120));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'waitlist_max_price_check') then
    alter table waitlist_entries add constraint waitlist_max_price_check
      check (max_price is null or max_price > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'waitlist_who_check') then
    alter table waitlist_entries add constraint waitlist_who_check
      check (customer_id is not null or email is not null) not valid;
  end if;
end $$;

drop trigger if exists waitlist_updated_at on waitlist_entries;
create trigger waitlist_updated_at
  before update on waitlist_entries
  for each row execute function set_updated_at();

-- Backfill: existing entries belong to the customer with that email, came
-- from the old Sold-page form, and get at least 30 days before expiring.
update waitlist_entries w
   set customer_id = c.id
  from customers c
 where w.customer_id is null
   and c.email = lower(btrim(w.email));

update waitlist_entries
   set source = 'legacy',
       expires_at = greatest(created_at + interval '90 days', now() + interval '30 days')
 where expires_at is null;

-- Duplicate open entries (same person, style, size) from the old form: keep
-- the newest open.
update waitlist_entries w
   set status = 'cancelled'
  from waitlist_entries newer
 where w.status = 'open' and newer.status = 'open'
   and w.customer_id = newer.customer_id
   and w.product_id = newer.product_id
   and coalesce(w.size, '') = coalesce(newer.size, '')
   and (newer.created_at, newer.id) > (w.created_at, w.id);

-- One open entry per person + style + size (joining again updates it).
create unique index if not exists waitlist_one_open_idx
  on waitlist_entries (customer_id, product_id, coalesce(size, ''))
  where status = 'open' and product_id is not null and customer_id is not null;
create index if not exists waitlist_open_match_idx
  on waitlist_entries (product_id) where status = 'open';
create index if not exists waitlist_customer_idx on waitlist_entries (customer_id);
create index if not exists waitlist_expiring_idx on waitlist_entries (expires_at) where status = 'open';

-- Joining is server-side now (identity + throttle); anon can't insert directly.
drop policy if exists anon_insert_waitlist on waitlist_entries;
revoke insert on table waitlist_entries from anon;

-- A signed-in customer can read their own Hunt List (edits go through the server).
drop policy if exists waitlist_self_read on waitlist_entries;
create policy waitlist_self_read on waitlist_entries
  for select to authenticated
  using (customer_id in (select id from customers where user_id = auth.uid()));

-- ---------------------------------------------------------------------------
-- Early access
-- ---------------------------------------------------------------------------
alter table units add column if not exists early_access_until timestamptz;
grant select (early_access_until) on table units to authenticated;

create table if not exists hunt_offers (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  token_hash  text not null unique,
  entry_id    uuid not null references waitlist_entries (id) on delete cascade,
  unit_id     uuid not null references units (id) on delete cascade,
  customer_id uuid references customers (id) on delete cascade,
  expires_at  timestamptz not null,
  emailed     boolean not null default false,
  opened_at   timestamptz,
  order_id    uuid references orders (id) on delete set null
);
create index if not exists hunt_offers_unit_idx on hunt_offers (unit_id);
create index if not exists hunt_offers_entry_idx on hunt_offers (entry_id);

alter table hunt_offers enable row level security;
drop policy if exists hunt_offers_staff_read on hunt_offers;
create policy hunt_offers_staff_read on hunt_offers
  for select to authenticated using (is_staff());
revoke all on table hunt_offers from anon, authenticated;
grant select on table hunt_offers to authenticated;
grant select, insert, update, delete on table hunt_offers to service_role;

-- Pairs in their early-access window are invisible to the public.
drop view if exists units_public;
create view units_public as
  select u.id, u.created_at, u.product_id, u.size, u.condition_grade,
         u.condition_notes, u.unit_photos,
         case when u.status = 'available' then u.asking_price end as asking_price,
         u.status
  from units u
  join products p on p.id = u.product_id
  where p.status in ('live', 'archived')
    and u.status <> 'removed'
    and not (u.status in ('available', 'reserved')
             and u.early_access_until is not null
             and u.early_access_until > now());

revoke all on table units_public from anon, authenticated;
grant select on table units_public to anon, authenticated, service_role;

-- reserve_unit_hold: during early access only a live offer for this pair can
-- hold it. (Replaces the 2-argument version; callers use named args.)
drop function if exists reserve_unit_hold(uuid, int);
create or replace function reserve_unit_hold(
  p_unit_id uuid,
  p_minutes int default 30,
  p_offer_token_hash text default null
)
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
     and (u.early_access_until is null
          or u.early_access_until <= now()
          or exists (
            select 1 from hunt_offers o
             where o.unit_id = u.id
               and o.token_hash = p_offer_token_hash
               and o.expires_at > now()
          ))
   returning u.id into v_id;

  return case when v_id is null then null else v_hold end;
end;
$$;

revoke all on function reserve_unit_hold(uuid, int, text) from public, anon, authenticated;
grant execute on function reserve_unit_hold(uuid, int, text) to service_role;
