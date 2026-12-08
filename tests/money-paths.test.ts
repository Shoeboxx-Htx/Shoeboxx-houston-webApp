/**
 * Money-path integration tests against the live Postgres (the heart of the
 * checkout: race safety, reservation expiry, and sale confirmation). Uses a
 * dedicated throwaway product so it never touches real inventory, and cleans up
 * after itself. Concurrency is real — two separate pooled connections.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import pg from "pg";

const TEST_SLUG = "__test_moneypath_product__";
const url = process.env.DATABASE_URL;

let pool: pg.Pool;
let productId: string;

beforeAll(async () => {
  if (!url) throw new Error("DATABASE_URL not set (see .env.local)");
  pool = new pg.Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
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
  if (pool) {
    await pool.query(
      "delete from orders where unit_id in (select id from units where product_id = $1)",
      [productId],
    );
    await pool.query("delete from products where slug = $1", [TEST_SLUG]);
    await pool.end();
  }
});

async function newUnit(price = 100, status = "available"): Promise<string> {
  const r = await pool.query(
    "insert into units (product_id, size, condition_grade, asking_price, status) values ($1,'M 10','DS',$2,$3) returning id",
    [productId, price, status],
  );
  return r.rows[0].id;
}

async function unitRow(id: string) {
  const r = await pool.query("select * from units where id = $1", [id]);
  return r.rows[0];
}

describe("reservation race safety", () => {
  it("two truly-concurrent reservations yield exactly one winner (no oversell)", async () => {
    const unit = await newUnit();
    const [a, b] = await Promise.all([
      pool.query("select reserve_unit($1, 15) as ok", [unit]),
      pool.query("select reserve_unit($1, 15) as ok", [unit]),
    ]);
    const wins = [a.rows[0].ok, b.rows[0].ok].filter(Boolean).length;
    expect(wins).toBe(1);
    expect((await unitRow(unit)).status).toBe("reserved");
  });

  it("a second reservation on a held unit fails", async () => {
    const unit = await newUnit();
    expect((await pool.query("select reserve_unit($1,15) ok", [unit])).rows[0].ok).toBe(true);
    expect((await pool.query("select reserve_unit($1,15) ok", [unit])).rows[0].ok).toBe(false);
  });

  it("does not reserve a unit whose product is not live", async () => {
    const unit = await newUnit();
    await pool.query("update products set status='draft' where id=$1", [productId]);
    const res = await pool.query("select reserve_unit($1,15) ok", [unit]);
    await pool.query("update products set status='live' where id=$1", [productId]);
    expect(res.rows[0].ok).toBe(false);
  });
});

describe("reservation expiry (lazy release)", () => {
  it("an expired hold is reclaimed by the next reservation", async () => {
    const unit = await newUnit();
    expect((await pool.query("select reserve_unit($1,15) ok", [unit])).rows[0].ok).toBe(true);
    // Force the hold to have expired.
    await pool.query(
      "update units set reserved_until = now() - interval '1 minute' where id=$1",
      [unit],
    );
    // Next reservation should succeed (reclaims the expired hold).
    expect((await pool.query("select reserve_unit($1,15) ok", [unit])).rows[0].ok).toBe(true);
  });

  it("release_expired_reservations frees only lapsed holds", async () => {
    const fresh = await newUnit();
    const stale = await newUnit();
    await pool.query("select reserve_unit($1,15)", [fresh]);
    await pool.query("select reserve_unit($1,15)", [stale]);
    await pool.query(
      "update units set reserved_until = now() - interval '1 minute' where id=$1",
      [stale],
    );
    await pool.query("select release_expired_reservations()");
    expect((await unitRow(fresh)).status).toBe("reserved");
    expect((await unitRow(stale)).status).toBe("available");
  });
});

describe("sale confirmation (webhook core)", () => {
  it("confirm_unit_sale transitions reserved -> sold exactly once", async () => {
    const unit = await newUnit(250);
    await pool.query("select reserve_unit($1,15)", [unit]);
    const order = await pool.query(
      "insert into orders (amount, currency, payment_status) values (250,'usd','paid') returning id",
    );
    const orderId = order.rows[0].id;

    const first = await pool.query("select confirm_unit_sale($1,250,$2) ok", [unit, orderId]);
    expect(first.rows[0].ok).toBe(true);

    const row = await unitRow(unit);
    expect(row.status).toBe("sold");
    expect(row.sale_channel).toBe("online");
    expect(Number(row.sold_price)).toBe(250);
    expect(row.order_id).toBe(orderId);

    // A retry / second confirmation must NOT re-sell.
    const second = await pool.query("select confirm_unit_sale($1,250,$2) ok", [unit, orderId]);
    expect(second.rows[0].ok).toBe(false);
  });

  it("cannot confirm a unit that was never reserved", async () => {
    const unit = await newUnit();
    const order = await pool.query(
      "insert into orders (amount, payment_status) values (100,'paid') returning id",
    );
    const res = await pool.query("select confirm_unit_sale($1,100,$2) ok", [
      unit,
      order.rows[0].id,
    ]);
    expect(res.rows[0].ok).toBe(false);
    expect((await unitRow(unit)).status).toBe("available");
  });
});

describe("in-store sale", () => {
  it("marks sold with estimated price when none is given", async () => {
    const unit = await newUnit(180);
    const res = await pool.query("select mark_unit_sold_instore($1, null) ok", [unit]);
    expect(res.rows[0].ok).toBe(true);
    const row = await unitRow(unit);
    expect(row.status).toBe("sold");
    expect(row.sale_channel).toBe("in_store");
    expect(row.sold_price_estimated).toBe(true);
    expect(Number(row.sold_price)).toBe(180); // falls back to asking price
  });

  it("records the exact price when provided (not estimated)", async () => {
    const unit = await newUnit(180);
    await pool.query("select mark_unit_sold_instore($1, 150)", [unit]);
    const row = await unitRow(unit);
    expect(Number(row.sold_price)).toBe(150);
    expect(row.sold_price_estimated).toBe(false);
  });
});

/**
 * Run `sql` as an API caller: the given Postgres role with a Supabase-style JWT
 * claim set (sub = random uuid with no profile row, i.e. a plain customer).
 * Rolled back, so it never changes data even if the call succeeded.
 */
async function asApiRole(role: "anon" | "authenticated", sql: string, params: unknown[]) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(
      "select set_config('request.jwt.claims', $1, true), set_config('request.jwt.claim.role', $2, true)",
      [JSON.stringify({ role, sub: crypto.randomUUID() }), role],
    );
    await client.query(`set local role ${role}`);
    return await client.query(sql, params);
  } finally {
    await client.query("rollback");
    client.release();
  }
}

describe("API callers cannot abuse inventory functions (0007)", () => {
  it("a signed-in customer cannot mark a unit sold", async () => {
    const unit = await newUnit();
    await expect(
      asApiRole("authenticated", "select mark_unit_sold_instore($1, null)", [unit]),
    ).rejects.toThrow(/not allowed/i);
    expect((await unitRow(unit)).status).toBe("available");
  });

  it("anon cannot reserve a unit directly", async () => {
    const unit = await newUnit();
    await expect(
      asApiRole("anon", "select reserve_unit($1, 15)", [unit]),
    ).rejects.toThrow(/permission denied/i);
    expect((await unitRow(unit)).status).toBe("available");
  });

  it("a signed-in customer cannot reserve a unit directly", async () => {
    const unit = await newUnit();
    await expect(
      asApiRole("authenticated", "select reserve_unit($1, 15)", [unit]),
    ).rejects.toThrow(/permission denied/i);
  });

  it("reserve_unit caps the hold at 60 minutes", async () => {
    const unit = await newUnit();
    await pool.query("select reserve_unit($1, 525600)", [unit]);
    const row = await unitRow(unit);
    const mins = (new Date(row.reserved_until).getTime() - Date.now()) / 60000;
    expect(mins).toBeLessThanOrEqual(60.5);
  });
});
