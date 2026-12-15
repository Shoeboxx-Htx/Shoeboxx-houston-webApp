-- ============================================================================
-- Quiet emails (owner decision 2026-12-15: "we don't want to excessively
-- bother our email list, at all").
--
--   * shop_settings.auto_emails_enabled — master switch for automatic
--     personal emails (new in your size, markdown alerts). OFF by default.
--   * shop_settings.email_gap_days — at most one automatic email per customer
--     in this many days (default 14, 7-90).
--   * customers.alert_new_in_size / alert_price_drops now default OFF: a
--     customer turns each one on themselves. Existing rows are switched off
--     too (they were on only because of the old default; turning an email
--     OFF never needs consent).
--   * Hunt List renewal emails are gone: entries quietly close after a year
--     (src/lib/constants.ts HUNT_EXPIRY_DAYS). No DB change needed for that.
--
-- Store credit never expires (it never did: credit_ledger has no expiry).
-- void_stale_credit_holds() only gives back credit that was reserved for a
-- checkout the customer abandoned. Idempotent.
-- ============================================================================

alter table shop_settings add column if not exists auto_emails_enabled boolean not null default false;
alter table shop_settings add column if not exists email_gap_days int not null default 14;
do $$ begin
  alter table shop_settings add constraint shop_settings_email_gap_check
    check (email_gap_days between 7 and 90);
exception when duplicate_object then null; end $$;

-- Public view: append the two new columns (nothing private).
create or replace view shop_settings_public as
  select id, updated_at, name, short_name, tagline, city_label, email, phone,
         instagram_url, instagram_handle, logo_url, street1, street2, city,
         state, zip, country, hours, timezone, pickup_promise, pickup_hold_days,
         sales_tax_rate, holds_enabled, hold_deposit_usd, hold_hours,
         auto_emails_enabled, email_gap_days
  from shop_settings
  where id = 1;
revoke all on table shop_settings_public from anon, authenticated;
grant select on table shop_settings_public to anon, authenticated, service_role;

-- Hunt List entries last a year (no renewal email).
alter table waitlist_entries alter column expires_at set default now() + interval '365 days';

alter table customers alter column alert_new_in_size set default false;
alter table customers alter column alert_price_drops set default false;

-- One-time: switch off alerts nobody chose. Guarded so re-running this file
-- later never undoes a customer's own choice.
do $$ begin
  if not exists (
    select 1 from pg_description d join pg_class c on c.oid = d.objoid
     where c.relname = 'shop_settings' and d.description like '%quiet-emails-0042%'
  ) then
    update customers set alert_new_in_size = false, alert_price_drops = false
     where alert_new_in_size or alert_price_drops;
    comment on table shop_settings is 'Single-row shop settings (0020). quiet-emails-0042 applied.';
  end if;
end $$;
