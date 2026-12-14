import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { getStripeWebhookSecret } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendOrderConfirmation } from "@/lib/email/resend";
import { CATALOG_TAG } from "@/lib/queries/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const stripe = getStripe();
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, getStripeWebhookSecret());
  } catch (err) {
    console.error("[webhook] signature verification failed:", err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      // Delayed payment methods report success later. Checkout is card-only
      // now, but handle it anyway so a paid session can never be dropped.
      case "checkout.session.async_payment_succeeded":
        await handleCompleted(event.data.object);
        break;
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed":
        await handleExpired(event.data.object);
        break;
      default:
        break;
    }
  } catch (err) {
    console.error(`[webhook] error handling ${event.type}:`, err);
    // 500 tells Stripe to retry.
    return NextResponse.json({ error: "Handler error" }, { status: 500 });
  }

  // Opportunistic lazy cleanup of any lapsed holds.
  try {
    await createSupabaseAdminClient().rpc("release_expired_reservations");
  } catch {
    /* non-critical */
  }

  return NextResponse.json({ received: true });
}

async function handleCompleted(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return;

  // Pre-orders take a different path (no one-of-one unit to reserve).
  if (session.metadata?.type === "preorder") {
    await handlePreorder(session);
    return;
  }

  const unitId = session.metadata?.unit_id;
  if (!unitId) {
    console.error("[webhook] completed session missing unit_id metadata");
    return;
  }

  const admin = createSupabaseAdminClient();
  const amount = (session.amount_total ?? 0) / 100;
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  // Shipping lives in collected_information.shipping_details on newer API
  // versions; fall back to customer_details. Accessed defensively.
  const collected = (
    session as unknown as {
      collected_information?: { shipping_details?: unknown };
    }
  ).collected_information;
  const shipping = collected?.shipping_details ?? session.customer_details ?? null;
  const shippingName =
    shipping && typeof shipping === "object" && "name" in shipping
      ? (shipping as { name?: unknown }).name
      : null;
  const customerName =
    (typeof shippingName === "string" && shippingName) ||
    session.customer_details?.name ||
    null;

  // Idempotency: stripe_session_id is unique. If the order already exists this
  // is a Stripe retry — but a previous attempt may have crashed between the
  // insert and confirming the sale, so resume instead of assuming it finished.
  const { data: order, error: insertErr } = await admin
    .from("orders")
    .insert({
      stripe_session_id: session.id,
      stripe_payment_intent: paymentIntentId,
      unit_id: unitId,
      customer_id: session.metadata?.customer_id || null,
      customer_email: session.customer_details?.email ?? null,
      customer_name: customerName,
      customer_phone: session.customer_details?.phone ?? null,
      amount,
      currency: session.currency ?? "usd",
      payment_status: session.payment_status,
      shipping: shipping as never,
    })
    .select("id")
    .maybeSingle();

  let orderId: string;
  if (insertErr) {
    if (insertErr.code !== "23505") throw new Error(`order insert: ${insertErr.message}`);

    // Retry of a session we've seen. Finished already, or resume?
    const { data: existing, error: readErr } = await admin
      .from("orders")
      .select("id, payment_status")
      .eq("stripe_session_id", session.id)
      .maybeSingle();
    if (readErr || !existing) {
      throw new Error(`order lookup after duplicate: ${readErr?.message ?? "not found"}`);
    }
    // Oversell refund already completed on an earlier attempt.
    if (existing.payment_status !== "paid") return;

    const { data: unitNow, error: unitErr } = await admin
      .from("units")
      .select("status, order_id")
      .eq("id", unitId)
      .maybeSingle();
    if (unitErr) throw new Error(`unit lookup on retry: ${unitErr.message}`);
    // Sale was confirmed on an earlier attempt — fully processed.
    if (unitNow?.status === "sold" && unitNow.order_id === existing.id) return;

    orderId = existing.id; // earlier attempt died mid-way: finish it below
  } else {
    orderId = order!.id;
  }

  // Atomic -> sold. With a hold token (0013) it only succeeds for OUR hold
  // (or if the lapsed unit is still free). Sessions created before 0013 carry
  // no token and use the original reserved -> sold check.
  const holdId = session.metadata?.hold_id;
  const { data: confirmed, error: confirmErr } = holdId
    ? await admin.rpc("confirm_unit_sale_hold", {
        p_unit_id: unitId,
        p_sold_price: amount,
        p_order_id: orderId,
        p_hold_id: holdId,
      })
    : await admin.rpc("confirm_unit_sale", {
        p_unit_id: unitId,
        p_sold_price: amount,
        p_order_id: orderId,
      });
  if (confirmErr) throw new Error(`confirm_unit_sale: ${confirmErr.message}`);

  if (!confirmed) {
    // The unit couldn't be claimed (e.g. a lapsed hold was taken by someone
    // else). Never oversell: refund and flag the order. If the refund call
    // fails, throw (500) so Stripe retries — the order stays "paid" so the
    // retry path above resumes here. The idempotency key makes a repeat call
    // return the same refund instead of creating a second one.
    if (paymentIntentId) {
      try {
        await getStripe().refunds.create(
          { payment_intent: paymentIntentId },
          { idempotencyKey: `oversell-refund-${paymentIntentId}` },
        );
      } catch (err) {
        // Idempotency keys last 24h but Stripe retries for days: a late retry
        // finding the charge already refunded is success, not a failure.
        const code = (err as { code?: string }).code;
        if (code !== "charge_already_refunded") throw err;
      }
    } else {
      console.error(`[webhook] oversell on order ${orderId} has no payment intent — refund manually in Stripe`);
    }
    const { error: flagErr } = await admin
      .from("orders")
      .update({ payment_status: "refunded_oversell" })
      .eq("id", orderId);
    // Retry so the admin Orders page doesn't show a refunded order as "To ship".
    if (flagErr) throw new Error(`flag refunded order ${orderId}: ${flagErr.message}`);
    console.error(`[webhook] oversell averted, refunded order ${orderId} unit ${unitId}`);
    return;
  }

  // Sold. Refresh public catalog and send the confirmation.
  revalidateTag(CATALOG_TAG, "max");

  const { data: unit } = await admin
    .from("units")
    .select("size, condition_grade, product_id")
    .eq("id", unitId)
    .maybeSingle();
  const { data: product } = unit
    ? await admin
        .from("products")
        .select("brand, model, colorway")
        .eq("id", unit.product_id)
        .maybeSingle()
    : { data: null };

  if (session.customer_details?.email && unit && product) {
    const title = product.colorway
      ? `${product.brand} ${product.model} "${product.colorway}"`
      : `${product.brand} ${product.model}`;
    await sendOrderConfirmation({
      to: session.customer_details.email,
      productTitle: title,
      size: unit.size,
      conditionGrade: unit.condition_grade,
      amount,
      orderId,
    });
  }
}

async function handlePreorder(session: Stripe.Checkout.Session) {
  const releaseId = session.metadata?.release_id;
  if (!releaseId) return;
  const admin = createSupabaseAdminClient();
  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? null);

  const { error } = await admin.from("preorders").insert({
    release_id: releaseId,
    customer_id: session.metadata?.customer_id || null,
    customer_email: session.customer_details?.email ?? null,
    size: session.metadata?.size ?? null,
    amount: (session.amount_total ?? 0) / 100,
    phone: session.customer_details?.phone ?? null,
    stripe_session_id: session.id,
    stripe_payment_intent: paymentIntentId,
    status: "paid",
  });
  if (error && error.code !== "23505") {
    throw new Error(`preorder insert: ${error.message}`);
  }
}

async function handleExpired(session: Stripe.Checkout.Session) {
  // Pre-order sessions have no held unit to release.
  if (session.metadata?.type === "preorder") return;
  const unitId = session.metadata?.unit_id;
  if (!unitId) return;
  const admin = createSupabaseAdminClient();
  const holdId = session.metadata?.hold_id;
  if (holdId) {
    // Free the hold only if it is still THIS session's hold — a later buyer
    // may already have reserved the unit after ours lapsed (0013).
    const { error } = await admin.rpc("release_unit_hold", {
      p_unit_id: unitId,
      p_hold_id: holdId,
    });
    if (error) throw new Error(`release_unit_hold: ${error.message}`);
  } else {
    // Pre-0013 session (no token): only release a hold that has lapsed, so a
    // fresh hold by another buyer is never freed.
    await admin
      .from("units")
      .update({ status: "available", reserved_until: null })
      .eq("id", unitId)
      .eq("status", "reserved")
      .lt("reserved_until", new Date().toISOString());
  }
  revalidateTag(CATALOG_TAG, "max");
}
