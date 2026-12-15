-- ============================================================================
-- Personalization (Site v2 plan, "Customer database and personalization").
--
--   * customers.personalize        — shopper can switch off "For you" sorting.
--   * customers.alert_new_in_size  — weekly "new this week in your size" email.
--   * customers.alert_price_drops  — markdown alerts on pairs they looked at.
--   * customers.preferred_send_hour — optional fixed hour (0-23, store time);
--                                    null = learned from when they browse.
--   * price_drops       — every markdown on an available pair, logged by a
--                         trigger. A markdown is a STORE event: the new price
--                         is the same for everyone, online and in store.
--   * personal_emails   — what personal email went to whom and when (dedupe,
--                         frequency caps, audit).
--
-- Guardrails (see src/lib/personalize/README.md): personalization only
-- reorders and filters; it never changes a price, never invents scarcity,
-- and every email needs marketing consent (email_opt_in) + the type toggle.
-- Idempotent: safe to run more than once.
-- ============================================================================

alter table customers add column if not exists personalize boolean not null default true;
alter table customers add column if not exists alert_new_in_size boolean not null default true;
alter table customers add column if not exists alert_price_drops boolean not null default true;
alter table customers add column if not exists preferred_send_hour smallint;

do $$ begin
  alter table customers add constraint customers_send_hour_check
    check (preferred_send_hour is null or preferred_send_hour between 0 and 23);
exception when duplicate_object then null; end $$;

-- Customers edit their own toggles (0016 grants listed columns only).
grant update (personalize, alert_new_in_size, alert_price_drops, preferred_send_hour)
  on table customers to authenticated;

-- ---------------------------------------------------------------------------
-- Markdown log
-- ---------------------------------------------------------------------------
create table if not exists price_drops (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  unit_id     uuid not null references units (id) on delete cascade,
  product_id  uuid not null references products (id) on delete cascade,
  old_price   numeric(10, 2) not null,
  new_price   numeric(10, 2) not null,
  constraint price_drops_is_drop check (new_price < old_price)
);
create index if not exists price_drops_created_idx on price_drops (created_at desc);
create index if not exists price_drops_unit_idx on price_drops (unit_id, created_at desc);

-- Runs as the table owner so staff edits (via RLS) can still write the log.
create or replace function units_log_price_drop()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'available'
     and old.asking_price is not null
     and new.asking_price < old.asking_price then
    insert into price_drops (unit_id, product_id, old_price, new_price)
    values (new.id, new.product_id, old.asking_price, new.asking_price);
  end if;
  return null;
end;
$$;
revoke all on function units_log_price_drop() from public, anon, authenticated;

drop trigger if exists units_log_price_drop on units;
create trigger units_log_price_drop
  after update of asking_price on units
  for each row execute function units_log_price_drop();

-- ---------------------------------------------------------------------------
-- Personal email log
-- ---------------------------------------------------------------------------
create table if not exists personal_emails (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  customer_id   uuid not null references customers (id) on delete cascade,
  kind          text not null check (kind in ('new_in_size', 'price_drop')),
  scheduled_for timestamptz not null default now(),
  unit_ids      uuid[] not null default '{}',
  provider_id   text
);
create index if not exists personal_emails_customer_idx on personal_emails (customer_id, kind, created_at desc);

-- ---------------------------------------------------------------------------
-- RLS + grants
-- ---------------------------------------------------------------------------
alter table price_drops     enable row level security;
alter table personal_emails enable row level security;

drop policy if exists price_drops_staff_read on price_drops;
create policy price_drops_staff_read on price_drops
  for select to authenticated using (is_staff());

drop policy if exists personal_emails_staff_read on personal_emails;
create policy personal_emails_staff_read on personal_emails
  for select to authenticated using (has_perm('manage_customers'));

revoke all on table price_drops, personal_emails from anon, authenticated;
grant select on table price_drops, personal_emails to authenticated;
grant select, insert, update, delete on table price_drops, personal_emails to service_role;
