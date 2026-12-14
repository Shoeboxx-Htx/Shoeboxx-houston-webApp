/**
 * Database tests for customers (0016/0017), the Hunt List early-access window
 * (0018) and swipes (0019), against the same Postgres as money-paths.test.ts
 * (DATABASE_URL). Uses throwaway rows and cleans up after itself.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash } from "node:crypto";
import pg from "pg";

const TEST_SLUG = "__test_customers_product__";
const url = process.env.DATABASE_URL;
let pool: pg.Pool;
let productId: string;
const users: string[] = [];
const emails: string[] = [];

beforeAll(async () => {
  if (!url) throw new Error("DATABASE_URL not set (see .env.local)");
  pool = new pg.Pool({
    connectionString: url,
    ssl: /@(localhost|127\.0\.0\.1)[:/]|host=\/tmp/.test(url) ? false : { rejectUnauthorized: false },
    max: 4,
  });
  await pool.query("delete from products where slug = $1", [TEST_SLUG]);
  const r = await pool.query(
    "insert into products (brand, model, slug, status) values ('TestBrand','TestModel',$1,'live') returning id",
    [TEST_SLUG],
  );
  productId = r.rows[0].id;
});

afterAll(async () => {
  if (!pool) return;
  await pool.query("delete from products where slug = $1", [TEST_SLUG]);
  if (emails.length) await pool.query("delete from customers where email = any($1)", [emails]);
  if (users.length) {
    await pool.query("delete from customers where user_id = any($1)", [users]);
    await pool.query("delete from profiles where id = any($1)", [users]);
    await pool.query("delete from auth.users where id = any($1)", [users]);
  }
  await pool.end();
});

function email() {
  const e = `${crypto.randomUUID()}@test.local`;
  emails.push(e);
  return e;
}

async function newUser(role: "customer" | "staff", perms: Record<string, boolean> = {}) {
  const id = crypto.randomUUID();
  const e = email();
  users.push(id);
  await pool.query("insert into auth.users (id, email) values ($1, $2)", [id, e]);
  if (role === "staff") {
    await pool.query("update profiles set role='staff', permissions=$2 where id=$1", [id, JSON.stringify(perms)]);
  }
  return { id, email: e };
}

async function asUser(userId: string | null, sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  const role = userId ? "authenticated" : "anon";
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role, sub: userId ?? undefined }),
    ]);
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

async function newUnit(price = 300) {
  const r = await pool.query(
    "insert into units (product_id, size, condition_grade, asking_price) values ($1, '10.5', 'DS', $2) returning id",
    [productId, price],
  );
  return r.rows[0].id as string;
}

describe("customers (0016)", () => {
  it("a signup gets a customer record linked to the login", async () => {
    const u = await newUser("customer");
    const r = await pool.query("select email, user_id from customers where user_id = $1", [u.id]);
    expect(r.rows[0]).toMatchObject({ email: u.email, user_id: u.id });
  });

  it("upsert_customer finds by email, then phone, and never steals a phone", async () => {
    const a = email();
    const b = email();
    const id1 = (await pool.query("select upsert_customer($1, '+17135550101', 'A', null, 'in_store') id", [a])).rows[0].id;
    const id2 = (await pool.query("select upsert_customer(null, '+17135550101', null, null, 'in_store') id")).rows[0].id;
    expect(id2).toBe(id1);
    const id3 = (await pool.query("select upsert_customer($1, '+17135550101', null, null, 'checkout') id", [b])).rows[0].id;
    expect(id3).toBe(id1); // new email, known phone: same person, email not overwritten
    const bogus = (await pool.query("select upsert_customer(null, '12345', null, null, 'in_store') id")).rows[0].id;
    expect(bogus).toBeNull();
    await pool.query("delete from customers where id = $1", [id1]);
  });

  it("a customer reads and edits only their own row; staff can't opt anyone in", async () => {
    const me = await newUser("customer");
    const other = await newUser("customer");
    const seen = await asUser(me.id, "select user_id from customers");
    expect(seen.rows.map((r) => r.user_id)).toEqual([me.id]);

    await asUser(me.id, "update customers set email_opt_in = true, shoe_sizes = '{10.5}' where user_id = $1", [me.id]);
    const log = await pool.query(
      "select channel, granted, actor from customer_consents cc join customers c on c.id = cc.customer_id where c.user_id = $1",
      [me.id],
    );
    expect(log.rows).toEqual([{ channel: "email", granted: true, actor: "customer" }]);

    const staff = await newUser("staff", { manage_customers: true });
    await expect(
      asUser(staff.id, "update customers set sms_opt_in = true where user_id = $1", [other.id]),
    ).rejects.toThrow(/only the customer/i);
    // ...but can turn one off.
    await asUser(staff.id, "update customers set email_opt_in = false where user_id = $1", [me.id]);
    const after = await pool.query("select email_opt_in from customers where user_id = $1", [me.id]);
    expect(after.rows[0].email_opt_in).toBe(false);
  });

  it("customers can't change their email or login link, and anon sees nothing", async () => {
    const me = await newUser("customer");
    await expect(asUser(me.id, "update customers set email = 'x@y.z' where user_id = $1", [me.id])).rejects.toThrow(
      /permission denied/i,
    );
    await expect(asUser(null, "select * from customers")).rejects.toThrow(/permission denied/i);
    await expect(asUser(null, "select * from customer_events")).rejects.toThrow(/permission denied/i);
  });

  it("customer_summary: staff without manage_customers get no rows; with it, spend rolls up", async () => {
    const buyer = (await pool.query("select upsert_customer($1, null, null, null, 'in_store') id", [email()])).rows[0].id;
    const unit = await newUnit(250);
    await pool.query("select mark_unit_sold_instore($1, 240)", [unit]);
    await pool.query("update units set buyer_id = $1 where id = $2", [buyer, unit]);

    const plain = await newUser("staff", { manage_orders: true });
    const crm = await newUser("staff", { manage_customers: true });
    expect((await asUser(plain.id, "select id from customer_summary where id = $1", [buyer])).rows).toHaveLength(0);
    const row = (await asUser(crm.id, "select purchases, spend::float from customer_summary where id = $1", [buyer])).rows[0];
    expect(row).toEqual({ purchases: 1, spend: 240 });
    // sold_price itself stays column-revoked.
    await expect(asUser(crm.id, "select sold_price from units where id = $1", [unit])).rejects.toThrow(/permission denied/i);
  });
});

describe("Hunt List early access (0018)", () => {
  it("hides the pair from the public and only a live offer can hold it", async () => {
    const unit = await newUnit();
    await pool.query("update units set early_access_until = now() + interval '30 minutes' where id = $1", [unit]);
    expect((await asUser(null, "select id from units_public where id = $1", [unit])).rows).toHaveLength(0);

    const noToken = await pool.query("select reserve_unit_hold($1, 30) hold", [unit]);
    expect(noToken.rows[0].hold).toBeNull();

    const cust = (await pool.query("select upsert_customer($1, null, null, null, 'hunt_list') id", [email()])).rows[0].id;
    const entry = (
      await pool.query(
        "insert into waitlist_entries (customer_id, product_id, size, source) values ($1, $2, '10.5', 'product_page') returning id",
        [cust, productId],
      )
    ).rows[0].id;
    const hash = createHash("sha256").update("hunt:tok").digest("hex");
    await pool.query(
      "insert into hunt_offers (token_hash, entry_id, unit_id, customer_id, expires_at) values ($1,$2,$3,$4, now() + interval '30 minutes')",
      [hash, entry, unit, cust],
    );
    const wrong = await pool.query("select reserve_unit_hold($1, 30, $2) hold", [unit, "nope"]);
    expect(wrong.rows[0].hold).toBeNull();
    const ok = await pool.query("select reserve_unit_hold($1, 30, $2) hold", [unit, hash]);
    expect(ok.rows[0].hold).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("after the window the pair is public and anyone can hold it", async () => {
    const unit = await newUnit();
    await pool.query("update units set early_access_until = now() - interval '1 minute' where id = $1", [unit]);
    expect((await asUser(null, "select id from units_public where id = $1", [unit])).rows).toHaveLength(1);
    expect((await pool.query("select reserve_unit_hold($1, 30) hold", [unit])).rows[0].hold).not.toBeNull();
  });

  it("the public can no longer write the waitlist directly", async () => {
    await expect(
      asUser(null, "insert into waitlist_entries (email, product_id) values ('a@b.co', $1)", [productId]),
    ).rejects.toThrow(/permission denied/i);
  });

  it("one open entry per person + style + size", async () => {
    const cust = (await pool.query("select upsert_customer($1, null, null, null, 'hunt_list') id", [email()])).rows[0].id;
    const ins = "insert into waitlist_entries (customer_id, product_id, size) values ($1, $2, '11')";
    await pool.query(ins, [cust, productId]);
    await expect(pool.query(ins, [cust, productId])).rejects.toThrow(/duplicate/i);
  });
});

describe("swipes (0019)", () => {
  it("identifying claims the browser's anonymous swipes and events", async () => {
    const anon = crypto.randomUUID();
    await pool.query(
      "insert into swipes (anon_id, product_id, condition, action, deck_source, shown_price) values ($1, $2, 'new', 'like', 'comeback', 300)",
      [anon, productId],
    );
    await pool.query("insert into customer_events (anon_id, type, product_id) values ($1, 'product_view', $2)", [anon, productId]);
    const cust = (await pool.query("select upsert_customer($1, null, null, null, 'swipe') id", [email()])).rows[0].id;
    await pool.query("select link_anon_to_customer($1, $2)", [anon, cust]);
    const s = await pool.query("select count(*)::int n from swipes where customer_id = $1", [cust]);
    const e = await pool.query("select count(*)::int n from customer_events where customer_id = $1", [cust]);
    expect(s.rows[0].n).toBe(1);
    expect(e.rows[0].n).toBe(1);
  });

  it("anon and plain customers can't read swipes", async () => {
    await expect(asUser(null, "select * from swipes")).rejects.toThrow(/permission denied/i);
    const me = await newUser("customer");
    expect((await asUser(me.id, "select * from swipes")).rows).toHaveLength(0);
  });
});
