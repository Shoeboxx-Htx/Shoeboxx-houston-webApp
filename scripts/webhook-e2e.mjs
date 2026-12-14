/**
 * End-to-end proof of the Stripe webhook route: create a throwaway live
 * product+unit, reserve it, fire a properly-SIGNED checkout.session.completed
 * at the running dev server, and assert the unit flips reserved -> sold with an
 * order persisted. Also checks idempotency (retry) and bad-signature rejection.
 *
 *   node scripts/webhook-e2e.mjs   (dev server must be running on :3000)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import Stripe from "stripe";

const env = Object.fromEntries(
  readFileSync(join(process.cwd(), ".env.local"), "utf8")
    .split("\n")
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    }),
);

const stripe = new Stripe(env.STRIPE_SECRET_KEY);
const secret = env.STRIPE_WEBHOOK_SECRET;
const ENDPOINT = "http://localhost:3000/api/webhooks/stripe";
const SLUG = "__test_webhook_e2e__";

const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  // Local throwaway Postgres has no TLS; Supabase needs it.
  ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(env.DATABASE_URL ?? "")
    ? false
    : { rejectUnauthorized: false },
});

let pass = 0;
let fail = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? ` — ${extra}` : ""}`);
  if (ok) pass++;
  else fail++;
};

async function post(payload, { badSig = false } = {}) {
  const sig = badSig
    ? "t=1,v1=deadbeef"
    : stripe.webhooks.generateTestHeaderString({ payload, secret });
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "stripe-signature": sig, "content-type": "application/json" },
    body: payload,
  });
  return res.status;
}

function completedEvent(unitId, productId, sessionId, holdId) {
  return JSON.stringify({
    id: "evt_" + Date.now(),
    object: "event",
    type: "checkout.session.completed",
    data: {
      object: {
        id: sessionId,
        object: "checkout.session",
        payment_status: "paid",
        amount_total: 27063,
        amount_subtotal: 25000,
        total_details: { amount_tax: 2063, amount_shipping: 0, amount_discount: 0 },
        currency: "usd",
        payment_intent: "pi_test_e2e",
        consent: { terms_of_service: "accepted", promotions: null },
        customer_details: {
          email: "buyer@example.com",
          name: "Test Buyer",
          address: { line1: "1 Main St", city: "Houston", state: "TX", postal_code: "77002", country: "US" },
        },
        metadata: {
          unit_id: unitId,
          product_id: productId,
          product_slug: SLUG,
          hold_id: holdId,
          client_ip: "203.0.113.7",
          user_agent: "e2e-test",
        },
      },
    },
  });
}

try {
  await pool.query("delete from products where slug=$1", [SLUG]);
  const prod = await pool.query(
    "insert into products (brand,model,slug,status) values ('TestBrand','WebhookModel',$1,'live') returning id",
    [SLUG],
  );
  const productId = prod.rows[0].id;
  const u = await pool.query(
    "insert into units (product_id,size,condition_grade,asking_price,status) values ($1,'M 10','DS',250,'available') returning id",
    [productId],
  );
  const unitId = u.rows[0].id;

  // Reserve (as checkout would) then fire the signed completed event.
  const holdId = (await pool.query("select reserve_unit_hold($1,30) h", [unitId])).rows[0].h;
  const sessionId = "cs_test_e2e_" + Date.now();
  const status1 = await post(completedEvent(unitId, productId, sessionId, holdId));
  check("signed completed webhook -> 200", status1 === 200, `status ${status1}`);

  const row = (await pool.query("select * from units where id=$1", [unitId])).rows[0];
  check("unit transitioned reserved -> sold", row.status === "sold", `status ${row.status}`);
  check("sale channel is online", row.sale_channel === "online");
  check("sold price recorded (250)", Number(row.sold_price) === 250);

  const ord = await pool.query("select * from orders where stripe_session_id=$1", [sessionId]);
  check("order persisted", ord.rows.length === 1);
  check("unit linked to order", row.order_id === ord.rows[0]?.id);
  check("customer email captured", ord.rows[0]?.customer_email === "buyer@example.com");
  const o = ord.rows[0] ?? {};
  check("sold price excludes sales tax (subtotal 250)", Number(row.sold_price) === 250);
  check("charged amount + tax recorded", Number(o.amount) === 270.63 && Number(o.tax_amount) === 20.63);
  check("terms acceptance timestamped", !!o.terms_accepted_at);
  check("billing address saved", o.billing_address?.postal_code === "77002");
  check("buyer IP saved", o.client_ip === "203.0.113.7");
  check("item snapshot frozen", o.item_snapshot?.size === "M 10" && o.item_snapshot?.condition_grade === "DS");

  // A dispute opens on that payment -> recorded on the order.
  const disputeStatus = await post(
    JSON.stringify({
      id: "evt_d_" + Date.now(),
      object: "event",
      type: "charge.dispute.created",
      data: {
        object: {
          id: "dp_test_e2e",
          object: "dispute",
          amount: 27063,
          reason: "fraudulent",
          status: "needs_response",
          payment_intent: "pi_test_e2e",
          created: Math.floor(Date.now() / 1000),
          evidence_details: { due_by: Math.floor(Date.now() / 1000) + 7 * 86400 },
        },
      },
    }),
  );
  const od = (await pool.query("select * from orders where stripe_session_id=$1", [sessionId])).rows[0];
  check(
    "dispute recorded on order",
    disputeStatus === 200 && od?.dispute_status === "needs_response" && od?.dispute_reason === "fraudulent" && !!od?.dispute_due_by,
    `status ${disputeStatus}`,
  );

  // Idempotency: replay the same event -> still 200, no duplicate order.
  const status2 = await post(completedEvent(unitId, productId, sessionId, holdId));
  const ordCount = (
    await pool.query("select count(*)::int c from orders where stripe_session_id=$1", [sessionId])
  ).rows[0].c;
  check("retry is idempotent (200, no duplicate order)", status2 === 200 && ordCount === 1, `count ${ordCount}`);

  // Bad signature -> 400.
  const statusBad = await post(completedEvent(unitId, productId, "cs_bad", holdId), { badSig: true });
  check("invalid signature rejected (400)", statusBad === 400, `status ${statusBad}`);

  // cleanup
  await pool.query("delete from orders where unit_id=$1", [unitId]);
  await pool.query("delete from products where slug=$1", [SLUG]);
  console.log(`\n${fail === 0 ? "✓ ALL PASSED" : "✗ " + fail + " FAILED"} (${pass} passed)`);
  process.exit(fail === 0 ? 0 : 1);
} catch (e) {
  console.error("ERROR:", e.message);
  await pool.query("delete from products where slug=$1", [SLUG]).catch(() => {});
  process.exit(1);
} finally {
  await pool.end();
}
