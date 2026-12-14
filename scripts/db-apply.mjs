/**
 * Apply the Shoeboxx schema + seed to a Postgres database.
 *
 * Usage:
 *   DATABASE_URL="postgresql://postgres:<pw>@db.<ref>.supabase.co:5432/postgres" \
 *   node scripts/db-apply.mjs [--no-seed]
 *
 * Idempotent: drops the app's objects first, then re-applies migration + seed.
 * Intended for dev. In production, prefer `supabase db push`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import pg from "pg";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, "..");

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error("ERROR: set DATABASE_URL (Supabase → Settings → Database → Connection string).");
  process.exit(1);
}
const withSeed = !process.argv.includes("--no-seed");

const teardown = `
drop table if exists auth_email_throttle cascade;
drop table if exists email_suppressions cascade;
drop table if exists email_campaigns cascade;
drop table if exists email_list_members cascade;
drop table if exists email_lists cascade;
drop view if exists deals_public cascade;
drop view if exists releases_public cascade;
drop table if exists deals cascade;
drop table if exists preorders cascade;
drop table if exists releases cascade;
drop type if exists release_status cascade;
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists handle_new_user() cascade;
drop function if exists is_staff() cascade;
drop function if exists is_owner() cascade;
drop function if exists has_perm(text) cascade;
drop table if exists profiles cascade;
drop type if exists app_role cascade;
drop view if exists units_public cascade;
drop view if exists products_public cascade;
drop table if exists inquiries cascade;
drop type if exists inquiry_type cascade;
drop table if exists drop_subscribers cascade;
drop table if exists waitlist_entries cascade;
drop table if exists orders cascade;
drop table if exists units cascade;
drop table if exists products cascade;
drop view if exists units_financials cascade;
drop table if exists rate_limit_events cascade;
drop function if exists reserve_unit_hold(uuid, int) cascade;
drop function if exists release_unit_hold(uuid, uuid) cascade;
drop function if exists confirm_unit_sale_hold(uuid, numeric, uuid, uuid) cascade;
drop function if exists guard_unit_private_columns() cascade;
drop function if exists reserve_unit(uuid, int) cascade;
drop function if exists confirm_unit_sale(uuid, numeric, uuid) cascade;
drop function if exists mark_unit_sold_instore(uuid, numeric) cascade;
drop function if exists release_expired_reservations() cascade;
drop function if exists set_updated_at() cascade;
drop type if exists category cascade;
drop type if exists product_status cascade;
drop type if exists unit_status cascade;
drop type if exists sale_channel cascade;
drop type if exists condition_grade cascade;
`;

const migrationsDir = join(root, "supabase/migrations");
const migrationFiles = readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();
const seed = readFileSync(join(root, "supabase/seed.sql"), "utf8");

const client = new pg.Client({
  connectionString: DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

try {
  await client.connect();
  console.log("• connected");
  await client.query(teardown);
  console.log("• teardown ok");
  for (const file of migrationFiles) {
    await client.query(readFileSync(join(migrationsDir, file), "utf8"));
    console.log(`• migration applied — ${file}`);
  }
  if (withSeed) {
    await client.query(seed);
    const { rows } = await client.query(
      "select (select count(*) from products) p, (select count(*) from units) u, (select count(*) from waitlist_entries) w",
    );
    console.log(`• seed applied — products=${rows[0].p} units=${rows[0].u} waitlist=${rows[0].w}`);
  }
  console.log("✓ done");
} catch (err) {
  console.error("✗ FAILED:", err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
