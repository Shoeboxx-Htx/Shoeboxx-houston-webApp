-- ============================================================================
-- Explicit table privileges for the API roles.
--
-- Supabase no longer auto-grants new tables in `public` to anon/authenticated/
-- service_role (see the note in supabase/config.toml). Migrations 0001–0006
-- relied on the old auto-grant, so on a brand-new project the app would get
-- "permission denied" everywhere (webhook can't write orders, admin can't
-- read, forms can't submit). This states every privilege explicitly.
--
-- Least privilege, with RLS still deciding which ROWS each role sees:
--   anon          — INSERT only on the 3 public forms; SELECT only on the
--                   public views. No access to any other base table.
--   authenticated — full DML on app tables; RLS policies (is_staff(), own
--                   orders/profile) restrict rows. Customers see nothing extra.
--   service_role  — full DML (server only: webhook, checkout, admin writes).
--
-- On an older project where the auto-grant gave anon ALL on every table, the
-- REVOKE below tightens that to the same least-privilege set. Idempotent:
-- safe to run more than once. Tables from 0009/0010 already grant explicitly
-- and are intentionally not touched here.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- ---- Base tables ----------------------------------------------------------
revoke all on table
  products, units, orders, waitlist_entries, drop_subscribers, inquiries,
  profiles, releases, preorders, deals,
  email_lists, email_list_members, email_campaigns
from anon;

grant select, insert, update, delete on table
  products, units, orders, waitlist_entries, drop_subscribers, inquiries,
  profiles, releases, preorders, deals,
  email_lists, email_list_members, email_campaigns
to authenticated, service_role;

-- Public forms (RLS insert policies from 0001–0003 already allow these rows).
grant insert on table waitlist_entries, drop_subscribers, inquiries to anon;

-- ---- Public views (never project cost_basis / sold_price) -----------------
revoke all on table products_public, units_public, releases_public, deals_public from anon;
grant select on table products_public, units_public, releases_public, deals_public
  to anon, authenticated, service_role;

-- ---- Future objects -------------------------------------------------------
-- New tables are server-only (service_role) by default. Every migration that
-- adds a table must ENABLE RLS and GRANT anon/authenticated explicitly — so a
-- forgotten policy can never silently expose a table to customers.
alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema public
  revoke all on tables from anon, authenticated;
