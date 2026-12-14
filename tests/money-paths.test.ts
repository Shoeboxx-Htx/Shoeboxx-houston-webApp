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
    // Local Postgres (no TLS) for a throwaway test DB; Supabase needs TLS.
    ssl: /@(localhost|127\.0\.0\.1)[:/]|host=\/tmp/.test(url)
      ? false
      : { rejectUnauthorized: false },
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

// ---------------------------------------------------------------------------
// 0013: hold tokens — a late "expired" event can't free someone else's hold.
// ---------------------------------------------------------------------------
/** Orders made by these tests are tagged so they can be cleaned up. */
async function testOrder(amount: number) {
  return pool.query(
    "insert into orders (amount, payment_status, stripe_session_id) values ($1,'paid',$2) returning id",
    [amount, `${TEST_SLUG}${crypto.randomUUID()}`],
  );
}

afterAll(async () => {
  await pool?.query("delete from orders where stripe_session_id like $1", [`${TEST_SLUG}%`]);
});
async function hold(unit: string): Promise<string | null> {
  return (await pool.query("select reserve_unit_hold($1, 30) h", [unit])).rows[0].h;
}

describe("hold tokens (0013)", () => {
  it("only one of two concurrent holds wins", async () => {
    const unit = await newUnit();
    const [a, b] = await Promise.all([
      pool.query("select reserve_unit_hold($1, 30) h", [unit]),
      pool.query("select reserve_unit_hold($1, 30) h", [unit]),
    ]);
    expect([a.rows[0].h, b.rows[0].h].filter(Boolean).length).toBe(1);
  });

  it("a stale hold's release does not free the newer hold", async () => {
    const unit = await newUnit();
    const holdA = await hold(unit);
    await pool.query("update units set reserved_until = now() - interval '1 minute' where id=$1", [unit]);
    const holdB = await hold(unit); // B reclaims the lapsed hold
    expect(holdB).toBeTruthy();
    expect(holdB).not.toBe(holdA);

    // A's late checkout.session.expired arrives.
    const released = await pool.query("select release_unit_hold($1,$2) ok", [unit, holdA]);
    expect(released.rows[0].ok).toBe(false);
    expect((await unitRow(unit)).status).toBe("reserved");

    // B's own release works.
    expect((await pool.query("select release_unit_hold($1,$2) ok", [unit, holdB])).rows[0].ok).toBe(true);
    expect((await unitRow(unit)).status).toBe("available");
  });

  it("confirms the sale for the matching hold, never for another buyer's", async () => {
    const unit = await newUnit(300);
    const holdA = await hold(unit);
    await pool.query("update units set reserved_until = now() - interval '1 minute' where id=$1", [unit]);
    const holdB = await hold(unit);
    const order = await testOrder(300);

    const a = await pool.query("select confirm_unit_sale_hold($1,300,$2,$3) ok", [unit, order.rows[0].id, holdA]);
    expect(a.rows[0].ok).toBe(false); // A gets refunded, B keeps the hold
    const b = await pool.query("select confirm_unit_sale_hold($1,300,$2,$3) ok", [unit, order.rows[0].id, holdB]);
    expect(b.rows[0].ok).toBe(true);
    const row = await unitRow(unit);
    expect(row.status).toBe("sold");
    expect(row.hold_id).toBeNull();
  });

  it("a paid lapsed hold still wins if nobody else took the unit", async () => {
    const unit = await newUnit(120);
    const holdA = await hold(unit);
    await pool.query("select release_unit_hold($1,$2)", [unit, holdA]); // e.g. lazily released
    const order = await testOrder(120);
    const res = await pool.query("select confirm_unit_sale_hold($1,120,$2,$3) ok", [unit, order.rows[0].id, holdA]);
    expect(res.rows[0].ok).toBe(true);
  });

  it("a unit sold in store can't be confirmed online", async () => {
    const unit = await newUnit(120);
    const holdA = await hold(unit);
    await pool.query("select mark_unit_sold_instore($1, null)", [unit]);
    const order = await testOrder(120);
    const res = await pool.query("select confirm_unit_sale_hold($1,120,$2,$3) ok", [unit, order.rows[0].id, holdA]);
    expect(res.rows[0].ok).toBe(false);
  });

  it("API roles cannot call the hold functions", async () => {
    const unit = await newUnit();
    await expect(asApiRole("authenticated", "select reserve_unit_hold($1, 30)", [unit])).rejects.toThrow(/permission denied/i);
    await expect(asApiRole("anon", "select release_unit_hold($1, $1)", [unit])).rejects.toThrow(/permission denied/i);
  });
});

// ---------------------------------------------------------------------------
// 0013: sold prices never public.
// ---------------------------------------------------------------------------
describe("public view hides sold prices (0013)", () => {
  it("units_public shows a price only for available units", async () => {
    const avail = await newUnit(222);
    const sold = await newUnit(333);
    await pool.query("select mark_unit_sold_instore($1, null)", [sold]);
    const r = await asApiRole(
      "anon",
      "select id, asking_price from units_public where id = any($1::uuid[])",
      [[avail, sold]],
    );
    const byId = Object.fromEntries(r.rows.map((x) => [x.id, x.asking_price]));
    expect(Number(byId[avail])).toBe(222);
    expect(byId[sold]).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 0013: staff permissions enforced by the database.
// ---------------------------------------------------------------------------
async function makeStaff(perms: Record<string, boolean>): Promise<string> {
  const id = crypto.randomUUID();
  await pool.query("insert into auth.users (id, email) values ($1, $2)", [id, `${id}@test.local`]);
  await pool.query("update profiles set role='staff', permissions=$2 where id=$1", [id, JSON.stringify(perms)]);
  return id;
}

async function asUser(userId: string, sql: string, params: unknown[] = []) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ role: "authenticated", sub: userId }),
    ]);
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

describe("staff permissions in the database (0013)", () => {
  const staffIds: string[] = [];
  afterAll(async () => {
    if (staffIds.length) await pool.query("delete from auth.users where id = any($1::uuid[])", [staffIds]);
  });

  it("staff without view_financials cannot select cost_basis or sold_price", async () => {
    const s = await makeStaff({ manage_inventory: true });
    staffIds.push(s);
    await expect(asUser(s, "select cost_basis from units limit 1")).rejects.toThrow(/permission denied/i);
    await expect(asUser(s, "select sold_price from units limit 1")).rejects.toThrow(/permission denied/i);
    const v = await asUser(s, "select count(*)::int n from units_financials");
    expect(v.rows[0].n).toBe(0);
  });

  it("staff with view_financials read private prices through units_financials", async () => {
    const unit = await newUnit(150);
    await pool.query("update units set cost_basis = 90 where id = $1", [unit]);
    const s = await makeStaff({ view_financials: true });
    staffIds.push(s);
    const v = await asUser(s, "select cost_basis from units_financials where unit_id = $1", [unit]);
    expect(Number(v.rows[0].cost_basis)).toBe(90);
  });

  it("an inventory editor without view_financials can't change cost or sold price", async () => {
    const unit = await newUnit(150);
    await pool.query("update units set cost_basis = 90 where id = $1", [unit]);
    const s = await makeStaff({ manage_inventory: true });
    staffIds.push(s);
    await asUser(s, "update units set cost_basis = 1, sold_price = 1, asking_price = 160 where id = $1", [unit]);
    const row = await unitRow(unit);
    expect(Number(row.cost_basis)).toBe(90);
    expect(row.sold_price).toBeNull();
    expect(Number(row.asking_price)).toBe(160);
  });

  it("staff without manage_inventory cannot edit units", async () => {
    const unit = await newUnit(150);
    const s = await makeStaff({ mark_sold: true });
    staffIds.push(s);
    const res = await asUser(s, "update units set asking_price = 1 where id = $1", [unit]);
    expect(res.rowCount).toBe(0);
    // ...but can still mark it sold in store.
    const sold = await asUser(s, "select mark_unit_sold_instore($1, null) ok", [unit]);
    expect(sold.rows[0].ok).toBe(true);
    expect(Number((await unitRow(unit)).sold_price)).toBe(150);
  });

  it("orders need manage_orders", async () => {
    const s = await makeStaff({ manage_inventory: true });
    staffIds.push(s);
    await testOrder(1);
    const r = await asUser(s, "select count(*)::int n from orders");
    expect(r.rows[0].n).toBe(0);
  });
});

describe("customers see their own order's item (0013)", () => {
  const ids: string[] = [];
  afterAll(async () => {
    if (ids.length) await pool.query("delete from auth.users where id = any($1::uuid[])", [ids]);
  });

  it("reads the unit + product of their own order, nothing else", async () => {
    const customer = crypto.randomUUID();
    await pool.query("insert into auth.users (id, email) values ($1, $2)", [customer, `${customer}@test.local`]);
    ids.push(customer);
    const mine = await newUnit(100);
    const other = await newUnit(100);
    await pool.query(
      "insert into orders (amount, payment_status, stripe_session_id, unit_id, customer_id) values (100,'paid',$1,$2,$3)",
      [`${TEST_SLUG}${crypto.randomUUID()}`, mine, customer],
    );
    const r = await asUser(customer, "select id, size from units where id = any($1::uuid[])", [[mine, other]]);
    expect(r.rows.map((x) => x.id)).toEqual([mine]);
    const p = await asUser(customer, "select count(*)::int n from products where id = $1", [productId]);
    expect(p.rows[0].n).toBe(1);
    await expect(asUser(customer, "select cost_basis from units")).rejects.toThrow(/permission denied/i);
  });
});

describe("pickup handover needs a logged ID check (0015)", () => {
  it("refuses picked_up without an ID check, allows it with one", async () => {
    const o = await testOrder(50);
    const id = o.rows[0].id;
    await pool.query("update orders set fulfillment_method='pickup' where id=$1", [id]);
    await expect(
      pool.query("update orders set fulfillment_status='picked_up', picked_up_at=now() where id=$1", [id]),
    ).rejects.toThrow(/orders_pickup_needs_id_check/);
    const staff = crypto.randomUUID();
    await pool.query("insert into auth.users (id, email) values ($1, $2)", [staff, `${staff}@test.local`]);
    try {
      await pool.query(
        "update orders set fulfillment_status='picked_up', picked_up_at=now(), pickup_checked_by=$2, pickup_id_matches=true, pickup_id_name='Doe' where id=$1",
        [id, staff],
      );
      expect((await pool.query("select fulfillment_status from orders where id=$1", [id])).rows[0].fulfillment_status).toBe("picked_up");
    } finally {
      await pool.query("delete from auth.users where id=$1", [staff]);
    }
    // the check record outlives the staff account
    expect((await pool.query("select pickup_checked_by from orders where id=$1", [id])).rows[0].pickup_checked_by).toBe(staff);
  });
});
