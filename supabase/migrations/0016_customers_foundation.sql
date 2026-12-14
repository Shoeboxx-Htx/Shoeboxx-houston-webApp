-- ============================================================================
-- Site v2 foundation: one customer record per person, sizes, opt-ins and an
-- interaction log (Site v2 plan, "Data model foundation").
--
--   * customers           — one row per person, online or in store. Keyed by
--                           email and/or phone; linked to a login when they
--                           have one (user_id). Sizes saved once are used by
--                           the shop, alerts, the swipe deck and emails.
--   * customer_consents   — append-only log of every email/SMS opt-in change
--                           (TCPA/CAN-SPAM proof: what, when, how).
--   * customer_anon_links — the anonymous browser id (cookie) behind a person,
--                           so browsing/swipes before signup join their profile.
--   * customer_events     — what people do on the site (views, sizes picked,
--                           searches, Hunt List joins, checkouts, purchases).
--   * customer_notes      — staff-only notes ("prefers pickup on Saturdays").
--   * units.buyer_id      — who bought the pair (online or in store), so every
--                           sale lands on one profile.
--
-- Condition is already structured (condition_grade enum, 0001) — no change.
--
-- Access:
--   * Staff need the new manage_customers permission to read/edit customers.
--   * A signed-in customer reads and edits their OWN row (sizes, name, phone,
--     opt-ins) and nothing else. Staff can turn opt-ins OFF but never ON:
--     consent has to come from the customer.
--   * Events, links and consents are written by the server only.
-- Idempotent: safe to run more than once.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- customers
-- ---------------------------------------------------------------------------
create table if not exists customers (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  user_id        uuid unique references auth.users (id) on delete set null,
  email          text unique,
  phone          text unique,
  full_name      text,
  shoe_sizes     text[] not null default '{}',
  apparel_sizes  text[] not null default '{}',
  email_opt_in   boolean not null default false,
  email_opt_in_at timestamptz,
  sms_opt_in     boolean not null default false,
  sms_opt_in_at  timestamptz,
  source         text not null default 'signup',
  constraint customers_email_lower check (email is null or email = lower(btrim(email))),
  constraint customers_phone_e164 check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  constraint customers_has_contact check (email is not null or phone is not null or user_id is not null),
  constraint customers_sizes_max check (cardinality(shoe_sizes) <= 6 and cardinality(apparel_sizes) <= 6),
  constraint customers_name_len check (full_name is null or length(full_name) <= 120),
  constraint customers_source_check check (
    source in ('signup', 'checkout', 'hunt_list', 'swipe', 'in_store', 'staff', 'backfill')
  )
);

create index if not exists customers_created_idx on customers (created_at desc);

drop trigger if exists customers_updated_at on customers;
create trigger customers_updated_at
  before update on customers
  for each row execute function set_updated_at();

-- ---------------------------------------------------------------------------
-- Consent log + guard. Every change to an opt-in is logged; staff can't
-- switch an opt-in ON for someone else (only the customer can consent).
-- ---------------------------------------------------------------------------
create table if not exists customer_consents (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  customer_id uuid not null references customers (id) on delete cascade,
  channel     text not null check (channel in ('email', 'sms')),
  granted     boolean not null,
  -- 'customer' (they did it), 'staff', 'server' (checkout/form/unsubscribe)
  actor       text not null
);
create index if not exists customer_consents_customer_idx on customer_consents (customer_id, created_at desc);

create or replace function customers_consent_guard()
returns trigger
language plpgsql
-- SECURITY INVOKER on purpose: current_user must be the caller's role.
set search_path = public
as $$
declare
  v_actor text;
  v_self boolean := false;
begin
  if current_user = 'authenticated' then
    v_self := new.user_id is not null and new.user_id = auth.uid();
    v_actor := case when v_self then 'customer' else 'staff' end;
    if not v_self then
      if new.email_opt_in and (tg_op = 'INSERT' or not old.email_opt_in) then
        raise exception 'Only the customer can opt in to marketing email.' using errcode = '42501';
      end if;
      if new.sms_opt_in and (tg_op = 'INSERT' or not old.sms_opt_in) then
        raise exception 'Only the customer can opt in to texts.' using errcode = '42501';
      end if;
    end if;
  else
    v_actor := 'server';
  end if;

  if tg_op = 'INSERT' or new.email_opt_in is distinct from old.email_opt_in then
    new.email_opt_in_at := case when new.email_opt_in then now() end;
  end if;
  if tg_op = 'INSERT' or new.sms_opt_in is distinct from old.sms_opt_in then
    new.sms_opt_in_at := case when new.sms_opt_in then now() end;
  end if;
  -- Remember who changed what; the AFTER trigger writes the log row.
  perform set_config('shoeboxx.consent_actor', v_actor, true);
  return new;
end;
$$;

-- The log is written by a SECURITY DEFINER trigger so customers (who can't
-- insert into customer_consents themselves) still leave a record.
create or replace function customers_consent_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text := coalesce(nullif(current_setting('shoeboxx.consent_actor', true), ''), 'server');
begin
  if (tg_op = 'INSERT' and new.email_opt_in) or (tg_op = 'UPDATE' and new.email_opt_in is distinct from old.email_opt_in) then
    insert into customer_consents (customer_id, channel, granted, actor) values (new.id, 'email', new.email_opt_in, v_actor);
  end if;
  if (tg_op = 'INSERT' and new.sms_opt_in) or (tg_op = 'UPDATE' and new.sms_opt_in is distinct from old.sms_opt_in) then
    insert into customer_consents (customer_id, channel, granted, actor) values (new.id, 'sms', new.sms_opt_in, v_actor);
  end if;
  return null;
end;
$$;
revoke all on function customers_consent_log() from public, anon, authenticated;

drop trigger if exists customers_consent_guard on customers;
create trigger customers_consent_guard
  before insert or update on customers
  for each row execute function customers_consent_guard();

drop trigger if exists customers_consent_log on customers;
create trigger customers_consent_log
  after insert or update on customers
  for each row execute function customers_consent_log();

-- ---------------------------------------------------------------------------
-- Anonymous browser id -> customer
-- ---------------------------------------------------------------------------
create table if not exists customer_anon_links (
  anon_id     uuid primary key,
  customer_id uuid not null references customers (id) on delete cascade,
  linked_at   timestamptz not null default now()
);
create index if not exists customer_anon_links_customer_idx on customer_anon_links (customer_id);

-- ---------------------------------------------------------------------------
-- Interaction log
-- ---------------------------------------------------------------------------
create table if not exists customer_events (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  customer_id uuid references customers (id) on delete cascade,
  anon_id     uuid,
  type        text not null,
  product_id  uuid references products (id) on delete set null,
  unit_id     uuid references units (id) on delete set null,
  size        text,
  brand       text,
  query       text,
  props       jsonb not null default '{}'::jsonb,
  constraint customer_events_who check (customer_id is not null or anon_id is not null),
  constraint customer_events_type_check check (type in (
    'product_view', 'size_select', 'search', 'search_no_results', 'hunt_join',
    'swipe', 'checkout_start', 'purchase', 'signup', 'profile_update'
  )),
  constraint customer_events_small check (
    pg_column_size(props) <= 2048
    and (query is null or length(query) <= 120)
    and (size is null or length(size) <= 20)
    and (brand is null or length(brand) <= 60)
  )
);
create index if not exists customer_events_customer_idx on customer_events (customer_id, created_at desc);
create index if not exists customer_events_anon_idx on customer_events (anon_id, created_at desc) where customer_id is null;
create index if not exists customer_events_product_idx on customer_events (product_id, created_at desc);
create index if not exists customer_events_type_idx on customer_events (type, created_at desc);

-- ---------------------------------------------------------------------------
-- Staff notes (separate table so customers never see them)
-- ---------------------------------------------------------------------------
create table if not exists customer_notes (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  customer_id uuid not null references customers (id) on delete cascade,
  author_id   uuid default auth.uid(),
  body        text not null check (length(btrim(body)) between 1 and 2000)
);
create index if not exists customer_notes_customer_idx on customer_notes (customer_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Who bought each pair
-- ---------------------------------------------------------------------------
alter table units add column if not exists buyer_id uuid references customers (id) on delete set null;
create index if not exists units_buyer_idx on units (buyer_id) where buyer_id is not null;

-- Column-level SELECT for API users (0013 pattern): add buyer_id, still no
-- cost_basis / sold_price.
grant select (buyer_id) on table units to authenticated;

-- ---------------------------------------------------------------------------
-- Server helpers (service_role only)
-- ---------------------------------------------------------------------------

-- Find-or-create a customer by email, then phone. Fills in missing contact
-- details / login without ever stealing a value another customer holds.
-- Invalid phones are dropped rather than failing the caller.
create or replace function upsert_customer(
  p_email   text default null,
  p_phone   text default null,
  p_name    text default null,
  p_user_id uuid default null,
  p_source  text default 'signup'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
  v_phone text := nullif(btrim(coalesce(p_phone, '')), '');
  v_name  text := nullif(left(btrim(coalesce(p_name, '')), 120), '');
  v_src   text := case when p_source in ('signup', 'checkout', 'hunt_list', 'swipe', 'in_store', 'staff', 'backfill')
                       then p_source else 'signup' end;
  v_id uuid;
begin
  if v_phone is not null and v_phone !~ '^\+[1-9][0-9]{7,14}$' then v_phone := null; end if;
  if v_email is not null and v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then v_email := null; end if;

  if p_user_id is not null then select id into v_id from customers where user_id = p_user_id; end if;
  if v_id is null and v_email is not null then select id into v_id from customers where email = v_email; end if;
  if v_id is null and v_phone is not null then select id into v_id from customers where phone = v_phone; end if;

  if v_id is null then
    if v_email is null and v_phone is null and p_user_id is null then return null; end if;
    insert into customers (email, phone, full_name, user_id, source)
    values (v_email, v_phone, v_name, p_user_id, v_src)
    on conflict do nothing
    returning id into v_id;
    if v_id is not null then return v_id; end if;
    -- Lost a race with a concurrent insert: use the winner.
    select id into v_id from customers
     where (v_email is not null and email = v_email)
        or (v_phone is not null and phone = v_phone)
        or (p_user_id is not null and user_id = p_user_id)
     limit 1;
    return v_id;
  end if;

  update customers c set
    email = coalesce(c.email, case when v_email is not null
                                    and not exists (select 1 from customers x where x.email = v_email)
                                   then v_email end),
    phone = coalesce(c.phone, case when v_phone is not null
                                    and not exists (select 1 from customers x where x.phone = v_phone)
                                   then v_phone end),
    user_id = coalesce(c.user_id, case when p_user_id is not null
                                        and not exists (select 1 from customers x where x.user_id = p_user_id)
                                       then p_user_id end),
    full_name = coalesce(c.full_name, v_name)
  where c.id = v_id;
  return v_id;
end;
$$;

-- Tie an anonymous browser id to a customer and claim its earlier events.
-- A shared device re-links to the most recent person.
create or replace function link_anon_to_customer(p_anon_id uuid, p_customer_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_anon_id is null or p_customer_id is null then return; end if;
  insert into customer_anon_links (anon_id, customer_id)
  values (p_anon_id, p_customer_id)
  on conflict (anon_id) do update set customer_id = excluded.customer_id, linked_at = now();

  update customer_events
     set customer_id = p_customer_id
   where anon_id = p_anon_id and customer_id is null;
end;
$$;

revoke all on function upsert_customer(text, text, text, uuid, text) from public, anon, authenticated;
revoke all on function link_anon_to_customer(uuid, uuid) from public, anon, authenticated;
grant execute on function upsert_customer(text, text, text, uuid, text) to service_role;
grant execute on function link_anon_to_customer(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- New logins get (or claim) a customer record by email.
-- ---------------------------------------------------------------------------
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, email, role)
  values (new.id, new.email, 'customer')
  on conflict (id) do nothing;

  if new.email is not null then
    perform upsert_customer(new.email, null, null, new.id, 'signup');
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table customers           enable row level security;
alter table customer_consents   enable row level security;
alter table customer_anon_links enable row level security;
alter table customer_events     enable row level security;
alter table customer_notes      enable row level security;

drop policy if exists customers_staff on customers;
create policy customers_staff on customers
  for all to authenticated
  using (has_perm('manage_customers')) with check (has_perm('manage_customers'));

drop policy if exists customers_self_read on customers;
create policy customers_self_read on customers
  for select to authenticated using (user_id = auth.uid());

drop policy if exists customers_self_update on customers;
create policy customers_self_update on customers
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists consents_staff_read on customer_consents;
create policy consents_staff_read on customer_consents
  for select to authenticated using (has_perm('manage_customers'));

drop policy if exists events_staff_read on customer_events;
create policy events_staff_read on customer_events
  for select to authenticated using (has_perm('manage_customers'));

drop policy if exists notes_staff on customer_notes;
create policy notes_staff on customer_notes
  for all to authenticated
  using (has_perm('manage_customers')) with check (has_perm('manage_customers'));

revoke all on table customers, customer_consents, customer_anon_links, customer_events, customer_notes
  from anon, authenticated;

-- Customers and staff: read rows RLS allows; edit only profile fields.
-- (email / user_id / source change only through the server.)
grant select on table customers to authenticated;
grant insert (email, phone, full_name, shoe_sizes, apparel_sizes, source) on table customers to authenticated;
grant update (full_name, phone, shoe_sizes, apparel_sizes, email_opt_in, sms_opt_in) on table customers to authenticated;
grant select on table customer_consents, customer_events to authenticated;
grant select, insert, delete on table customer_notes to authenticated;

grant select, insert, update, delete on table
  customers, customer_consents, customer_anon_links, customer_events, customer_notes
  to service_role;

-- ---------------------------------------------------------------------------
-- Backfill: everyone we already know about becomes a customer. Nobody is
-- opted in to marketing by backfill (no consent was recorded before).
-- ---------------------------------------------------------------------------
insert into customers (email, user_id, source)
select lower(btrim(u.email)), u.id, 'backfill'
  from auth.users u
  join profiles p on p.id = u.id and p.role = 'customer'
 where u.email is not null
on conflict do nothing;

insert into customers (email, full_name, source)
select distinct on (lower(btrim(o.customer_email)))
       lower(btrim(o.customer_email)), o.customer_name, 'backfill'
  from orders o
 where o.customer_email is not null and btrim(o.customer_email) <> ''
 order by lower(btrim(o.customer_email)), o.created_at desc
on conflict do nothing;

-- Phones from orders where valid and not already taken.
update customers c
   set phone = o.customer_phone
  from (
    select distinct on (lower(btrim(customer_email))) lower(btrim(customer_email)) as email, customer_phone
      from orders
     where customer_phone ~ '^\+[1-9][0-9]{7,14}$'
     order by lower(btrim(customer_email)), created_at desc
  ) o
 where c.email = o.email
   and c.phone is null
   and not exists (select 1 from customers x where x.phone = o.customer_phone);

insert into customers (email, source)
select distinct lower(btrim(email)), 'backfill' from waitlist_entries
 where email is not null and btrim(email) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
on conflict do nothing;

insert into customers (email, source)
select distinct lower(btrim(customer_email)), 'backfill' from preorders
 where customer_email is not null and btrim(customer_email) ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'
on conflict do nothing;

-- Online sales -> buyer.
update units u
   set buyer_id = c.id
  from orders o
  join customers c on c.email = lower(btrim(o.customer_email))
 where u.order_id = o.id
   and u.status = 'sold'
   and u.buyer_id is null;
