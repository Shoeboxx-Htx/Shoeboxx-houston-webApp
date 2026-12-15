/**
 * Database tests for personalization (0040) and RFID (0041), against the same
 * Postgres as the other *-db tests (DATABASE_URL). Throwaway rows, cleaned up.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";

const TEST_SLUG = "__test_personalize_rfid__";
const url = process.env.DATABASE_URL;
let pool: pg.Pool;
let productId: string;
const users: string[] = [];
const counts: string[] = [];
const epcs: string[] = [];

beforeAll(async () => {
  if (!url) throw new Error("DATABASE_URL not set (see .env.local)");
  pool = new pg.Pool({
    connectionString: url,
    ssl: /@(localhost|127\.0\.0\.1)[:/]|host=\/tmp/.test(url) ? false : { rejectUnauthorized: false },
    max: 4,
  });
  await pool.query("delete from products where slug = $1", [TEST_SLUG]);
  productId = (
    await pool.query("insert into products (brand, model, slug, status) values ('TestBrand','M',$1,'live') returning id", [TEST_SLUG])
  ).rows[0].id;
});

afterAll(async () => {
  if (!pool) return;
  if (counts.length) await pool.query("delete from rfid_counts where id = any($1)", [counts]);
  if (epcs.length) await pool.query("delete from rfid_tags where epc = any($1)", [epcs]);
  await pool.query("delete from products where slug = $1", [TEST_SLUG]);
  if (users.length) {
    await pool.query("delete from customers where user_id = any($1)", [users]);
    await pool.query("delete from profiles where id = any($1)", [users]);
    await pool.query("delete from auth.users where id = any($1)", [users]);
  }
  await pool.end();
});

async function newUser(role: "customer" | "staff", perms: Record<string, boolean> = {}) {
  const id = crypto.randomUUID();
  users.push(id);
  await pool.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test.local`]);
  if (role === "staff") {
    await pool.query("update profiles set role='staff', permissions=$2 where id=$1", [id, JSON.stringify(perms)]);
  }
  return id;
}

async function asUser(userId: string | null, sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  const role = userId ? "authenticated" : "anon";
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role, sub: userId ?? undefined })]);
    await client.query(`set local role ${role}`);
    const res = await client.query(sql, params);
    await client.query("commit");
    return res;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

async function newUnit(price = 300, status = "available") {
  return (
    await pool.query(
      "insert into units (product_id, size, condition_grade, asking_price, status) values ($1, '10', 'DS', $2, $3) returning id",
      [productId, price, status],
    )
  ).rows[0].id as string;
}

describe("personalization (0040)", () => {
  it("logs a markdown on an available pair, not a raise or a sold pair", async () => {
    const u = await newUnit(300);
    await pool.query("update units set asking_price = 250 where id = $1", [u]);
    await pool.query("update units set asking_price = 280 where id = $1", [u]);
    const sold = await newUnit(300, "sold");
    await pool.query("update units set asking_price = 200 where id = $1", [sold]);
    const rows = (await pool.query("select unit_id, old_price::float, new_price::float from price_drops where product_id = $1", [productId])).rows;
    expect(rows).toEqual([{ unit_id: u, old_price: 300, new_price: 250 }]);
  });

  it("customers switch their own alerts; anon and plain customers can't read the logs", async () => {
    const me = await newUser("customer");
    await asUser(me, "update customers set alert_price_drops = false, preferred_send_hour = 9, personalize = false where user_id = $1", [me]);
    const row = (await pool.query("select alert_price_drops, preferred_send_hour, personalize from customers where user_id = $1", [me])).rows[0];
    expect(row).toEqual({ alert_price_drops: false, preferred_send_hour: 9, personalize: false });
    await expect(asUser(me, "update customers set preferred_send_hour = 30 where user_id = $1", [me])).rejects.toThrow();
    await expect(asUser(null, "select * from price_drops")).rejects.toThrow(/permission denied/i);
    await expect(asUser(null, "select * from personal_emails")).rejects.toThrow(/permission denied/i);
    expect((await asUser(me, "select * from price_drops")).rows).toHaveLength(0);
    expect((await asUser(me, "select * from personal_emails")).rows).toHaveLength(0);
  });
});

describe("RFID (0041)", () => {
  it("staff with inventory access link tags and count; others can't", async () => {
    const inv = await newUser("staff", { manage_inventory: true });
    const clerk = await newUser("staff", { mark_sold: true });
    const shopper = await newUser("customer");
    const unit = await newUnit();
    const epc = `ABCD${crypto.randomUUID().replace(/-/g, "").slice(0, 20).toUpperCase()}`;
    epcs.push(epc);

    await asUser(inv, "insert into rfid_tags (epc, unit_id) values ($1, $2)", [epc, unit]);
    await expect(asUser(clerk, "insert into rfid_tags (epc) values ('ABCDABCDABCDABCDABCDABCD')")).rejects.toThrow();
    expect((await asUser(clerk, "select unit_id from rfid_tags where epc = $1", [epc])).rows).toEqual([{ unit_id: unit }]);
    expect((await asUser(shopper, "select * from rfid_tags")).rows).toHaveLength(0);
    await expect(asUser(null, "select * from rfid_tags")).rejects.toThrow(/permission denied/i);
    await expect(asUser(inv, "insert into rfid_tags (epc) values ('not-hex')")).rejects.toThrow();

    const count = (await asUser(inv, "insert into rfid_counts (zone) values ('Test') returning id")).rows[0].id as string;
    counts.push(count);
    const added = (await asUser(inv, "select record_rfid_reads($1, $2) n", [count, [epc.toLowerCase(), epc, "junk"]])).rows[0].n;
    expect(added).toBe(1);
    await asUser(inv, "select record_rfid_reads($1, $2)", [count, [epc]]);
    const read = (await pool.query("select reads from rfid_count_reads where count_id = $1", [count])).rows;
    expect(read).toEqual([{ reads: 3 }]);
    expect((await pool.query("select last_seen_at is not null seen from rfid_tags where epc = $1", [epc])).rows[0].seen).toBe(true);

    await expect(asUser(clerk, "select record_rfid_reads($1, $2)", [count, [epc]])).rejects.toThrow(/not allowed/i);
    await expect(asUser(null, "select record_rfid_reads($1, $2)", [count, [epc]])).rejects.toThrow(/permission denied/i);

    await asUser(inv, "update rfid_counts set status = 'closed' where id = $1", [count]);
    await expect(asUser(inv, "select record_rfid_reads($1, $2)", [count, [epc]])).rejects.toThrow(/closed/i);
  });

  it("our own tag serials only for inventory staff", async () => {
    const inv = await newUser("staff", { manage_inventory: true });
    const clerk = await newUser("staff", { mark_sold: true });
    const a = Number((await asUser(inv, "select next_rfid_serial() s")).rows[0].s);
    const b = Number((await asUser(inv, "select next_rfid_serial() s")).rows[0].s);
    expect(b).toBe(a + 1);
    await expect(asUser(clerk, "select next_rfid_serial()")).rejects.toThrow(/not allowed/i);
  });
});
