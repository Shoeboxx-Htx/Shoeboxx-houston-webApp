/**
 * In-store selling + paid holds (0020-0022) against a real Postgres. Same
 * pattern as money-paths: a throwaway product, cleaned up afterwards.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";

const TEST_SLUG = "__test_instore_product__";
const url = process.env.DATABASE_URL;

let pool: pg.Pool;
let productId: string;
const userIds: string[] = [];

beforeAll(async () => {
  if (!url) throw new Error("DATABASE_URL not set (see .env.local)");
  pool = new pg.Pool({
    connectionString: url,
    ssl: /@(localhost|127\.0\.0\.1)[:/]|host=\/tmp/.test(url)
      ? false
      : { rejectUnauthorized: false },
    max: 4,
  });
  await pool.query(
    "delete from in_store_sales where product_id in (select id from products where slug = $1)",
    [TEST_SLUG],
  );
  await pool.query("delete from products where slug = $1", [TEST_SLUG]);
  // Not live: in-store-only stock must still be sellable at the counter.
  const r = await pool.query(
    "insert into products (brand, model, slug, status) values ('TestBrand','InStore',$1,'draft') returning id",
    [TEST_SLUG],
  );
  productId = r.rows[0].id;
});

afterAll(async () => {
  if (!pool) return;
  await pool.query("delete from unit_holds where product_id = $1", [productId]);
  await pool.query("delete from in_store_sales where product_id = $1", [productId]);
  await pool.query("delete from products where slug = $1", [TEST_SLUG]);
  if (userIds.length) await pool.query("delete from auth.users where id = any($1::uuid[])", [userIds]);
  await pool.end();
});

async function newUnit(price = 200): Promise<string> {
  const r = await pool.query(
    "insert into units (product_id, size, condition_grade, asking_price, status) values ($1,'M 10','DS',$2,'available') returning id",
    [productId, price],
  );
  return r.rows[0].id;
}

async function unitRow(id: string) {
  const r = await pool.query(
    "select status, sold_price, sale_channel, label_code, hold_id, buyer_id from units where id = $1",
    [id],
  );
  return r.rows[0];
}

async function makeUser(perms: Record<string, boolean> | null): Promise<string> {
  const id = crypto.randomUUID();
  userIds.push(id);
  await pool.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test.local`]);
  if (perms) {
    await pool.query("update profiles set role='staff', permissions=$2 where id=$1", [id, JSON.stringify(perms)]);
  }
  return id;
}

async function asUser(userId: string, sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.role', 'authenticated', true)",
      [JSON.stringify({ role: "authenticated", sub: userId })],
    );
    await client.query("set local role authenticated");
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

describe("shop settings (0020)", () => {
  it("anyone can read the public settings, nobody but the owner can write", async () => {
    const r = await pool.query("select name, timezone from shop_settings_public");
    expect(r.rows).toHaveLength(1);
    const staff = await makeUser({ manage_inventory: true });
    const u = await asUser(staff, "update shop_settings set name = 'Hacked' where id = 1");
    expect(u.rowCount).toBe(0);
  });

  it("rejects an unknown time zone", async () => {
    await expect(
      pool.query("update shop_settings set timezone = 'Mars/Olympus' where id = 1"),
    ).rejects.toThrow();
  });
});

describe("labels (0021)", () => {
  it("every new unit gets a unique SBX- label code", async () => {
    const a = await unitRow(await newUnit());
    const b = await unitRow(await newUnit());
    expect(a.label_code).toMatch(/^SBX-[2-9A-HJKMNP-Z]{6}$/);
    expect(a.label_code).not.toBe(b.label_code);
  });
});

describe("record_in_store_sale (0021)", () => {
  it("staff with mark_sold sell a pair; the sale row has tax and total", async () => {
    const unit = await newUnit(200);
    const s = await makeUser({ mark_sold: true });
    const r = await asUser(
      s,
      "select record_in_store_sale($1, 'cash', 180, 14.85, null) id",
      [unit],
    );
    const saleId = r.rows[0].id;
    expect(saleId).toBeTruthy();
    const row = await unitRow(unit);
    expect(row.status).toBe("sold");
    expect(row.sale_channel).toBe("in_store");
    expect(Number(row.sold_price)).toBe(180);
    const sale = (await pool.query("select * from in_store_sales where id = $1", [saleId])).rows[0];
    expect(Number(sale.total)).toBeCloseTo(194.85);
    expect(sale.staff_id).toBe(s);
  });

  it("selling the same pair twice fails the second time", async () => {
    const unit = await newUnit();
    const first = await pool.query("select record_in_store_sale($1, 'tap') id", [unit]);
    const second = await pool.query("select record_in_store_sale($1, 'tap') id", [unit]);
    expect(first.rows[0].id).toBeTruthy();
    expect(second.rows[0].id).toBeNull();
  });

  it("customers and staff without mark_sold can't sell", async () => {
    const unit = await newUnit();
    const customer = await makeUser(null);
    const staff = await makeUser({ manage_inventory: true });
    await expect(asUser(customer, "select record_in_store_sale($1, 'cash')", [unit])).rejects.toThrow(/not allowed/i);
    await expect(asUser(staff, "select record_in_store_sale($1, 'cash')", [unit])).rejects.toThrow(/not allowed/i);
    expect((await unitRow(unit)).status).toBe("available");
  });

  it("staff can't fake a QR checkout (only the webhook records those)", async () => {
    const unit = await newUnit();
    const s = await makeUser({ mark_sold: true });
    await expect(asUser(s, "select record_in_store_sale($1, 'qr_checkout')", [unit])).rejects.toThrow(/stripe/i);
  });

  it("won't sell a pair someone is checking out online unless staff override", async () => {
    const unit = await newUnit();
    await pool.query("update products set status = 'live' where id = $1", [productId]);
    const hold = (await pool.query("select reserve_unit_hold($1, 30) h", [unit])).rows[0].h;
    await pool.query("update products set status = 'draft' where id = $1", [productId]);
    expect(hold).toBeTruthy();
    const blocked = await pool.query("select record_in_store_sale($1, 'cash') id", [unit]);
    expect(blocked.rows[0].id).toBeNull();
    const withHold = await pool.query("select record_in_store_sale($1, 'cash', null, 0, null, null, null, null, false, $2) id", [unit, hold]);
    expect(withHold.rows[0].id).toBeTruthy();
  });

  it("voiding puts the pair back on sale and clears the buyer", async () => {
    const unit = await newUnit(150);
    const s = await makeUser({ mark_sold: true });
    const sale = (await asUser(s, "select record_in_store_sale($1, 'cash') id", [unit])).rows[0].id;
    const v = await asUser(s, "select void_in_store_sale($1, 'wrong pair') ok", [sale]);
    expect(v.rows[0].ok).toBe(true);
    const row = await unitRow(unit);
    expect(row.status).toBe("available");
    expect(row.sold_price).toBeNull();
    expect(row.buyer_id).toBeNull();
    // Can't void twice.
    const again = await asUser(s, "select void_in_store_sale($1, 'x') ok", [sale]);
    expect(again.rows[0].ok).toBe(false);
  });

  it("customers only see their own, non-voided purchases; staff need mark_sold", async () => {
    const userId = await makeUser(null);
    // Signing up links (or creates) a customer row for the login.
    const cust = (await pool.query("select id from customers where user_id = $1", [userId])).rows[0].id;
    const unit = await newUnit();
    await pool.query("select record_in_store_sale($1, 'cash', null, 0, null, $2) id", [unit, cust]);
    const mine = await asUser(userId, "select count(*)::int n from in_store_sales");
    expect(mine.rows[0].n).toBe(1);
    const other = await makeUser(null);
    expect((await asUser(other, "select count(*)::int n from in_store_sales")).rows[0].n).toBe(0);
    const noPerm = await makeUser({ manage_inventory: true });
    expect((await asUser(noPerm, "select count(*)::int n from in_store_sales")).rows[0].n).toBe(0);
  });
});

describe("counter checkout + paid holds (0021-0022)", () => {
  it("reserve_unit_hold_instore works on unlisted stock and is server-only", async () => {
    const unit = await newUnit();
    const h = (await pool.query("select reserve_unit_hold_instore($1, 30) h", [unit])).rows[0].h;
    expect(h).toBeTruthy();
    expect((await unitRow(unit)).hold_id).toBe(h);
    const again = (await pool.query("select reserve_unit_hold_instore($1, 30) h", [unit])).rows[0].h;
    expect(again).toBeNull();
    const s = await makeUser({ mark_sold: true });
    await expect(asUser(s, "select reserve_unit_hold_instore($1, 30)", [unit])).rejects.toThrow(/permission denied/i);
  });

  it("extend_unit_hold only extends the matching hold", async () => {
    const unit = await newUnit();
    const h = (await pool.query("select reserve_unit_hold_instore($1, 30) h", [unit])).rows[0].h;
    const wrong = await pool.query("select extend_unit_hold($1, gen_random_uuid(), now() + interval '1 day') ok", [unit]);
    expect(wrong.rows[0].ok).toBe(false);
    const right = await pool.query("select extend_unit_hold($1, $2, now() + interval '1 day') ok", [unit, h]);
    expect(right.rows[0].ok).toBe(true);
  });

  it("release_paid_hold frees the pair once, and needs staff", async () => {
    const unit = await newUnit();
    const h = (await pool.query("select reserve_unit_hold_instore($1, 30) h", [unit])).rows[0].h;
    await pool.query("select extend_unit_hold($1, $2, now() + interval '1 day')", [unit, h]);
    const holdRow = (
      await pool.query(
        "insert into unit_holds (unit_id, product_id, customer_name, deposit, price_at_hold, hold_id, expires_at) values ($1,$2,'Test',25,200,$3, now() + interval '1 day') returning id",
        [unit, productId, h],
      )
    ).rows[0].id;
    const customer = await makeUser(null);
    await expect(asUser(customer, "select release_paid_hold($1)", [holdRow])).rejects.toThrow(/not allowed/i);
    const s = await makeUser({ manage_orders: true });
    expect((await asUser(s, "select release_paid_hold($1) ok", [holdRow])).rows[0].ok).toBe(true);
    expect((await unitRow(unit)).status).toBe("available");
    expect((await asUser(s, "select release_paid_hold($1) ok", [holdRow])).rows[0].ok).toBe(false);
  });
});
