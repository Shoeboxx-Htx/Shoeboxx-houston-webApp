import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import type Stripe from "stripe";
import type { Json } from "@/lib/types/database";
import { getStripe } from "@/lib/stripe";
import { getStripeWebhookSecret } from "@/lib/env";
import { logCustomerEvent } from "@/lib/customers/events";
import { closeHuntsForPurchase, recordOfferPurchase } from "@/lib/hunt/matching";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { randomBytes } from "node:crypto";
import {
  sendDisputeAlert,
  sendHoldConfirmation,
  sendInStoreReceipt,
  sendOrderConfirmation,
} from "@/lib/email/resend";
import { notifyStaff } from "@/lib/push";
import { getShopSettings } from "@/lib/shop-settings";
import { CATALOG_TAG } from "@/lib/queries/products";
import { storyPostIdForCode } from "@/lib/stories/attribution";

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
      // Disputes: record on the order and alert the owner the day one opens
      // (the response window is 7-21 days; missing it is an automatic loss).
      case "charge.dispute.created":
      case "charge.dispute.updated":
      case "charge.dispute.closed":
        await handleDispute(event.data.object, event.type === "charge.dispute.created");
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
  // Paid hold: a deposit to hold a pair for pickup (0022).
  if (session.metadata?.type === "hold") {
    await handlePaidHold(session);
    return;
  }

  const unitId = session.metadata?.unit_id;
  if (!unitId) {
    console.error("[webhook] completed session missing unit_id metadata");
    return;
  }

  const admin = createSupabaseAdminClient();
  const creditEntryId = validCreditEntry(session.metadata?.credit_entry_id);
  const creditCents = creditEntryId ? Math.max(0, parseInt(session.metadata?.credit_cents ?? "0", 10) || 0) : 0;
  // amount = what was charged (incl. tax + shipping). The pair's sale price
  // (revenue) is the subtotal, so analytics never count sales tax as revenue.
  const amount = (session.amount_total ?? 0) / 100;
  const subtotal = (session.amount_subtotal ?? session.amount_total ?? 0) / 100;
  const cents = (n: number | null | undefined) => (n == null ? null : n / 100);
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
  const isPickup = session.metadata?.fulfillment === "pickup";
  // Customer scanned a QR at the counter and paid on their phone (0021).
  const inStore = session.metadata?.channel === "in_store";
  const staffId = session.metadata?.staff_id;
  const validStaffId = staffId && /^[0-9a-f-]{36}$/i.test(staffId) ? staffId : null;
  const collectedShipping = collected?.shipping_details ?? null;
  // Pickup orders have no ship-to address (billing lives in billing_address).
  const shipping = isPickup || inStore ? null : (collectedShipping ?? session.customer_details ?? null);

  // Shipping: the service the buyer chose, and whether they changed the
  // address in Stripe after the rate was quoted (postage must be re-checked).
  let shippingService: Json | null = null;
  try {
    shippingService = session.metadata?.ship_service
      ? (JSON.parse(session.metadata.ship_service) as Json)
      : null;
  } catch {
    shippingService = null;
  }
  const quotedZip = session.metadata?.ship_quoted_zip ?? null;
  const shippedZip =
    collectedShipping && typeof collectedShipping === "object" && "address" in collectedShipping
      ? ((collectedShipping as { address?: { postal_code?: string | null } }).address?.postal_code ?? null)
      : null;
  const addressChanged =
    !isPickup && !inStore && !!quotedZip && !!shippedZip && shippedZip.slice(0, 5) !== quotedZip.slice(0, 5);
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
      // Dispute evidence (0014).
      billing_address: (session.customer_details?.address ?? null) as never,
      client_ip: session.metadata?.client_ip || null,
      user_agent: session.metadata?.user_agent || null,
      terms_accepted_at:
        session.consent?.terms_of_service === "accepted" ? new Date().toISOString() : null,
      subtotal,
      fulfillment_method: inStore ? "in_store" : isPickup ? "pickup" : "ship",
      // In store: handed over at the counter the moment it's paid.
      ...(inStore
        ? {
            fulfillment_status: "picked_up" as const,
            picked_up_at: new Date().toISOString(),
            pickup_checked_by: validStaffId,
          }
        : {}),
      // Pickup: the random token in the customer's pickup QR (0022).
      ...(isPickup ? { pickup_token: randomBytes(24).toString("base64url") } : {}),
      shipping_service: shippingService,
      address_changed: addressChanged,
      tax_amount: cents(session.total_details?.amount_tax),
      // Store credit spent through a one-time coupon (0030).
      credit_applied: creditCents / 100,
      payment_method: creditCents > 0 ? "card_and_credit" : "card",
      // The story post whose short link brought the buyer (0033).
      story_post_id: await storyPostIdForCode(session.metadata?.story_code),
      shipping_amount: cents(session.total_details?.amount_shipping),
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
    if (unitNow?.status === "sold" && unitNow.order_id === existing.id) {
      // An earlier attempt may have died before posting the credit spend.
      if (creditEntryId) {
        const { error: postErr } = await admin.rpc("post_credit_entry", {
          p_entry_id: creditEntryId,
          p_order_id: existing.id,
        });
        if (postErr) throw new Error(`post credit ${creditEntryId}: ${postErr.message}`);
      }
      return;
    }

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
        p_sold_price: subtotal,
        p_order_id: orderId,
        p_hold_id: holdId,
      })
    : await admin.rpc("confirm_unit_sale", {
        p_unit_id: unitId,
        p_sold_price: subtotal,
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
    // The store credit spent on it goes back to the customer.
    if (creditEntryId) {
      const { error: creditErr } = await admin.rpc("reverse_credit_redemption", {
        p_entry_id: creditEntryId,
        p_note: "Order refunded (pair already sold)",
      });
      if (creditErr) throw new Error(`reverse credit ${creditEntryId}: ${creditErr.message}`);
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

  // Store credit: the pending redemption becomes a posted spend.
  if (creditEntryId) {
    const { error: postErr } = await admin.rpc("post_credit_entry", {
      p_entry_id: creditEntryId,
      p_order_id: orderId,
    });
    if (postErr) throw new Error(`post credit ${creditEntryId}: ${postErr.message}`);
  }

  // Sold. Refresh public catalog and send the confirmation.
  revalidateTag(CATALOG_TAG, "max");

  if (inStore) {
    // Full price of the pair (a paid hold's deposit was charged earlier).
    const salePrice = Number(session.metadata?.sale_price ?? subtotal);
    await admin
      .from("units")
      .update({ sale_channel: "in_store", sold_price: Number.isFinite(salePrice) ? salePrice : subtotal })
      .eq("id", unitId);
  }

  const { data: unit } = await admin
    .from("units")
    .select("size, condition_grade, condition_notes, unit_photos, asking_price, product_id")
    .eq("id", unitId)
    .maybeSingle();
  const { data: product } = unit
    ? await admin
        .from("products")
        .select("brand, model, colorway, style_code, slug")
        .eq("id", unit.product_id)
        .maybeSingle()
    : { data: null };

  // The buyer's profile: find-or-create by email/phone/login, record who bought
  // the pair, and fold in their anonymous browsing. Best-effort.
  const buyerId = await attachBuyer(session, unitId, unit, product);
  const huntOffer = session.metadata?.hunt_offer;
  if (huntOffer && /^[0-9a-f]{64}$/.test(huntOffer)) await recordOfferPurchase(huntOffer, orderId);

  // Freeze the evidence: the pair exactly as sold, and how the card was
  // authenticated. Best-effort — a failure here must not block the sale.
  await recordEvidence(orderId, paymentIntentId, unit, product);

  if (inStore) {
    await recordQrSale(session, { orderId, unitId, paymentIntentId, amount, subtotal, buyerId, staffId: validStaffId, unit, product });
    return;
  }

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
      fulfillment: isPickup ? "pickup" : "ship",
      pickupToken: isPickup ? await pickupTokenFor(orderId) : null,
    });
  }

  // Alert staff devices (the admin also hears it live via Realtime).
  if (unit && product) {
    await notifyStaff({
      title: isPickup ? "New pickup order" : "New order to ship",
      body: `${product.brand} ${product.model} · size ${unit.size} · ${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount)}`,
      url: "/admin/orders",
      tag: `order-${orderId}`,
    });
  }
}

async function pickupTokenFor(orderId: string): Promise<string | null> {
  const { data } = await createSupabaseAdminClient()
    .from("orders")
    .select("pickup_token")
    .eq("id", orderId)
    .maybeSingle();
  return data?.pickup_token ?? null;
}

/**
 * In-store QR checkout paid: log the in-store sale (for the daily register
 * check), complete a paid hold if this finished one, and email a receipt.
 * Idempotent per order. Never throws (the sale itself is already confirmed).
 */
async function recordQrSale(
  session: Stripe.Checkout.Session,
  o: {
    orderId: string;
    unitId: string;
    paymentIntentId: string | null;
    amount: number;
    subtotal: number;
    buyerId: string | null;
    staffId: string | null;
    unit: { size: string; condition_grade: string; product_id: string } | null;
    product: { brand: string; model: string; colorway: string | null } | null;
  },
) {
  try {
    const admin = createSupabaseAdminClient();
    const { data: existing } = await admin.from("in_store_sales").select("id").eq("order_id", o.orderId).maybeSingle();
    if (existing) return;

    const deposit = Number(session.metadata?.deposit_applied || 0) || 0;
    const salePrice = Number(session.metadata?.sale_price ?? o.subtotal);
    const price = Number.isFinite(salePrice) ? salePrice : o.subtotal;
    const tax = (session.total_details?.amount_tax ?? 0) / 100;
    const holdRow = session.metadata?.paid_hold_row;
    const { data: sale, error } = await admin
      .from("in_store_sales")
      .insert({
        unit_id: o.unitId,
        product_id: o.unit?.product_id ?? session.metadata?.product_id ?? null,
        method: "qr_checkout",
        price,
        tax_amount: tax,
        deposit_applied: deposit,
        total: o.amount,
        stripe_payment_intent: o.paymentIntentId,
        order_id: o.orderId,
        customer_id: o.buyerId,
        receipt_email: session.customer_details?.email ?? null,
        receipt_phone: session.customer_details?.phone ?? null,
        staff_id: o.staffId,
        hold_id: session.metadata?.hold_id || null,
      })
      .select("id")
      .maybeSingle();
    if (error) {
      console.error(`[webhook] in-store sale insert failed for order ${o.orderId}:`, error.message);
      return;
    }
    if (holdRow && /^[0-9a-f-]{36}$/i.test(holdRow) && sale) {
      await admin
        .from("unit_holds")
        .update({ status: "completed", completed_at: new Date().toISOString(), sale_id: sale.id })
        .eq("id", holdRow)
        .eq("status", "active");
    }
    if (sale && session.customer_details?.email && o.unit && o.product) {
      const sent = await sendInStoreReceipt({
        to: session.customer_details.email,
        productTitle: o.product.colorway
          ? `${o.product.brand} ${o.product.model} "${o.product.colorway}"`
          : `${o.product.brand} ${o.product.model}`,
        size: o.unit.size,
        conditionGrade: o.unit.condition_grade,
        price,
        tax,
        depositApplied: deposit,
        total: o.amount,
        method: "qr_checkout",
        saleId: sale.id,
      });
      if (sent) await admin.from("in_store_sales").update({ receipt_sent_at: new Date().toISOString() }).eq("id", sale.id);
    }
  } catch (err) {
    console.error("[webhook] in-store sale bookkeeping failed:", err);
  }
}

/**
 * A shopper paid a deposit to hold a pair (0022). Turn the 30-minute checkout
 * hold into the paid hold (same token, longer expiry). If the pair was lost
 * meanwhile, refund the deposit — never hold a pair twice.
 */
async function handlePaidHold(session: Stripe.Checkout.Session) {
  const unitId = session.metadata?.unit_id;
  const holdId = session.metadata?.hold_id;
  if (!unitId || !holdId) {
    console.error("[webhook] hold session missing unit_id/hold_id");
    return;
  }
  const admin = createSupabaseAdminClient();
  const { data: seen } = await admin.from("unit_holds").select("id").eq("stripe_session_id", session.id).maybeSingle();
  if (seen) return; // Stripe retry

  const paymentIntentId =
    typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  const hours = Math.min(Math.max(Number(session.metadata?.hold_hours ?? 24) || 24, 1), 72);
  const until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
  const deposit = (session.amount_total ?? 0) / 100;
  const priceAtHold = Number(session.metadata?.price_at_hold ?? 0) || 0;
  const pickupAt = session.metadata?.pickup_at && !Number.isNaN(Date.parse(session.metadata.pickup_at))
    ? new Date(session.metadata.pickup_at).toISOString()
    : null;

  const { data: extended, error: extErr } = await admin.rpc("extend_unit_hold", {
    p_unit_id: unitId,
    p_hold_id: holdId,
    p_until: until,
  });
  if (extErr) throw new Error(`extend_unit_hold: ${extErr.message}`);

  // Profile for the person holding it.
  let customerId: string | null = null;
  try {
    const userId = session.metadata?.customer_id || null;
    const { data } = await admin.rpc("upsert_customer", {
      p_email: session.customer_details?.email ?? null,
      p_phone: session.customer_details?.phone ?? null,
      p_name: session.customer_details?.name ?? null,
      p_user_id: userId && /^[0-9a-f-]{36}$/i.test(userId) ? userId : null,
      p_source: "checkout",
    });
    customerId = data ?? null;
  } catch {
    /* best-effort */
  }

  const row = {
    unit_id: unitId,
    product_id: session.metadata?.product_id || null,
    customer_id: customerId,
    customer_email: session.customer_details?.email ?? null,
    customer_name: session.customer_details?.name ?? null,
    customer_phone: session.customer_details?.phone ?? null,
    deposit,
    price_at_hold: priceAtHold,
    stripe_session_id: session.id,
    stripe_payment_intent: paymentIntentId,
    hold_id: holdId,
    pickup_at: pickupAt,
    expires_at: until,
  };

  if (!extended) {
    // Lost the pair (hold lapsed and someone else bought it): refund.
    if (paymentIntentId) {
      try {
        await getStripe().refunds.create(
          { payment_intent: paymentIntentId },
          { idempotencyKey: `hold-refund-${paymentIntentId}` },
        );
      } catch (err) {
        const code = (err as { code?: string }).code;
        if (code !== "charge_already_refunded") throw err;
      }
    }
    const { error } = await admin.from("unit_holds").insert({ ...row, status: "refunded" });
    if (error && error.code !== "23505") throw new Error(`hold insert (refunded): ${error.message}`);
    console.error(`[webhook] paid hold lost the pair; refunded deposit ${paymentIntentId}`);
    return;
  }

  const { error } = await admin.from("unit_holds").insert({ ...row, status: "active" });
  if (error && error.code !== "23505") throw new Error(`hold insert: ${error.message}`);
  revalidateTag(CATALOG_TAG, "max");

  const { data: unit } = await admin.from("units").select("size, product_id").eq("id", unitId).maybeSingle();
  const { data: product } = unit
    ? await admin.from("products").select("brand, model, colorway").eq("id", unit.product_id).maybeSingle()
    : { data: null };
  const title = product
    ? product.colorway
      ? `${product.brand} ${product.model} "${product.colorway}"`
      : `${product.brand} ${product.model}`
    : "Your pair";
  if (session.customer_details?.email) {
    await sendHoldConfirmation({
      to: session.customer_details.email,
      name: session.customer_details.name ?? null,
      productTitle: title,
      size: unit?.size ?? null,
      deposit,
      priceAtHold,
      expiresAt: until,
      pickupAt,
    });
  }
  const shop = await getShopSettings();
  await notifyStaff({
    title: "New paid hold",
    body: `${title}${unit ? ` · size ${unit.size}` : ""}${pickupAt ? ` · pickup ${new Date(pickupAt).toLocaleString("en-US", { timeZone: shop.timezone, weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}`,
    url: "/admin/orders?view=holds",
    tag: `hold-${session.id}`,
  });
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
  // Unused store credit goes back to the customer's balance.
  const creditEntryId = validCreditEntry(session.metadata?.credit_entry_id);
  if (creditEntryId) {
    const { error } = await createSupabaseAdminClient().rpc("void_credit_entry", { p_entry_id: creditEntryId });
    if (error) throw new Error(`void credit ${creditEntryId}: ${error.message}`);
    const coupon = session.metadata?.credit_coupon;
    if (coupon) {
      try {
        await getStripe().coupons.del(coupon);
      } catch {
        /* already gone — harmless */
      }
    }
  }
  const unitId = session.metadata?.unit_id;
  if (!unitId) return;
  // An in-store QR that finished a paid hold: the hold stays (they can pay
  // another way, or come back).
  if (session.metadata?.keep_hold === "1") return;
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

type EvidenceUnit = {
  size: string;
  condition_grade: string;
  condition_notes: string | null;
  unit_photos: string[];
  asking_price: number;
} | null;
type EvidenceProduct = {
  brand: string;
  model: string;
  colorway: string | null;
  style_code: string | null;
  slug: string;
} | null;

/**
 * Save dispute evidence on the order: a frozen snapshot of the item (photos,
 * grade, notes) and the card's 3D Secure result + brand/last4. Never throws.
 */
async function recordEvidence(
  orderId: string,
  paymentIntentId: string | null,
  unit: EvidenceUnit,
  product: EvidenceProduct,
) {
  const admin = createSupabaseAdminClient();
  const patch: { item_snapshot?: Json; card?: Json; three_d_secure?: Json } = {};

  if (unit && product) {
    patch.item_snapshot = {
      brand: product.brand,
      model: product.model,
      colorway: product.colorway,
      style_code: product.style_code,
      slug: product.slug,
      size: unit.size,
      condition_grade: unit.condition_grade,
      condition_notes: unit.condition_notes,
      photos: unit.unit_photos,
      asking_price: unit.asking_price,
      captured_at: new Date().toISOString(),
    };
  }

  if (paymentIntentId) {
    try {
      const pi = await getStripe().paymentIntents.retrieve(
        paymentIntentId,
        { expand: ["latest_charge"] },
        // Keep the webhook fast; evidence is best-effort.
        { timeout: 8000, maxNetworkRetries: 1 },
      );
      const charge = typeof pi.latest_charge === "object" ? pi.latest_charge : null;
      const card = charge?.payment_method_details?.card;
      if (card) {
        patch.card = {
          brand: card.brand,
          last4: card.last4,
          wallet: card.wallet?.type ?? null,
          // Did the address / postcode / CVC match what the bank has on file?
          checks: card.checks
            ? {
                address_line1_check: card.checks.address_line1_check,
                address_postal_code_check: card.checks.address_postal_code_check,
                cvc_check: card.checks.cvc_check,
              }
            : null,
          country: card.country,
        };
        patch.three_d_secure = card.three_d_secure
          ? {
              result: card.three_d_secure.result,
              result_reason: card.three_d_secure.result_reason,
              version: card.three_d_secure.version,
              authentication_flow: card.three_d_secure.authentication_flow,
            }
          : { result: "not_requested" };
      }
    } catch (err) {
      console.error(`[webhook] evidence: couldn't read payment ${paymentIntentId}:`, err);
    }
  }

  if (Object.keys(patch).length === 0) return;
  const { error } = await admin.from("orders").update(patch).eq("id", orderId);
  if (error) console.error(`[webhook] evidence: save failed for order ${orderId}:`, error.message);
}

/**
 * charge.dispute.* — record the dispute on its order and, when one opens,
 * email the owner with the deadline and a link to the order's evidence.
 */
async function handleDispute(dispute: Stripe.Dispute, isNew: boolean) {
  const admin = createSupabaseAdminClient();
  const paymentIntentId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : (dispute.payment_intent?.id ?? null);
  const dueBy = dispute.evidence_details?.due_by
    ? new Date(dispute.evidence_details.due_by * 1000).toISOString()
    : null;

  let orderId: string | null = null;
  let productTitle: string | null = null;
  if (paymentIntentId) {
    const { data: order, error } = await admin
      .from("orders")
      .update({
        dispute_id: dispute.id,
        dispute_status: dispute.status,
        dispute_reason: dispute.reason,
        dispute_amount: dispute.amount / 100,
        dispute_due_by: dueBy,
        ...(isNew ? { dispute_opened_at: new Date(dispute.created * 1000).toISOString() } : {}),
      })
      .eq("stripe_payment_intent", paymentIntentId)
      .select("id, item_snapshot")
      .maybeSingle();
    if (error) throw new Error(`dispute update: ${error.message}`);
    orderId = order?.id ?? null;
    const snap = order?.item_snapshot as { brand?: string; model?: string; size?: string } | null;
    if (snap?.brand) productTitle = `${snap.brand} ${snap.model ?? ""} · size ${snap.size ?? "?"}`.trim();
  }

  if (isNew) {
    await sendDisputeAlert({
      amount: dispute.amount / 100,
      reason: dispute.reason,
      dueBy,
      orderId,
      productTitle,
      disputeId: dispute.id,
    });
  }
}

/** Link a completed online sale to the buyer's customer profile (0016). */
async function attachBuyer(
  session: Stripe.Checkout.Session,
  unitId: string,
  unit: { size: string; product_id: string } | null,
  product: { brand: string } | null,
): Promise<string | null> {
  try {
    const admin = createSupabaseAdminClient();
    const userId = session.metadata?.customer_id || null;
    const { data: customerId } = await admin.rpc("upsert_customer", {
      p_email: session.customer_details?.email ?? null,
      p_phone: session.customer_details?.phone ?? null,
      p_name: session.customer_details?.name ?? null,
      p_user_id: userId && /^[0-9a-f-]{36}$/i.test(userId) ? userId : null,
      p_source: "checkout",
    });
    if (!customerId) return null;
    await admin.from("units").update({ buyer_id: customerId }).eq("id", unitId);
    const anonId = session.metadata?.anon_id;
    if (anonId && /^[0-9a-f-]{36}$/i.test(anonId)) {
      await admin.rpc("link_anon_to_customer", { p_anon_id: anonId, p_customer_id: customerId });
    }
    await closeHuntsForPurchase(customerId, unit?.product_id ?? null, unit?.size ?? null);
    await logCustomerEvent({
      type: "purchase",
      customerId,
      productId: unit?.product_id ?? null,
      unitId,
      size: unit?.size ?? null,
      brand: product?.brand ?? null,
      props: {
        channel: session.metadata?.channel === "in_store" ? "in_store" : "online",
        fulfillment: session.metadata?.fulfillment ?? null,
      },
    });
    return customerId;
  } catch (err) {
    console.error("[webhook] attach buyer failed:", err);
    return null;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A credit_ledger id from session metadata, or null. */
function validCreditEntry(v: string | undefined): string | null {
  return v && UUID_RE.test(v) ? v : null;
}
