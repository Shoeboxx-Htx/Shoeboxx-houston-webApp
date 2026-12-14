"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { sendPickupReady, sendShippingNotification } from "@/lib/email/resend";
import { CARRIERS, carrierLabel, trackingUrl } from "@/lib/shipping";

type Result = { ok: boolean; message?: string };

const requireOrders = () => requireStaffPermission("manage_orders");

function refresh() {
  // Layout renders the "to ship" nav badge.
  revalidatePath("/admin", "layout");
  revalidatePath("/account");
}

const shipSchema = z.object({
  orderId: z.string().uuid(),
  carrier: z.enum(CARRIERS),
  trackingNumber: z
    .string()
    .trim()
    .max(64, "Tracking number is too long.")
    .regex(/^[A-Za-z0-9 -]*$/, "Tracking number: letters, numbers, spaces and dashes only.")
    .optional(),
  notify: z.boolean().default(true),
});

/**
 * Mark a paid online order shipped (optionally with tracking) and, by default,
 * email the customer. Re-running on a shipped order updates the tracking and
 * re-sends the email if notify is on.
 */
export async function markOrderShipped(input: unknown): Promise<Result> {
  const parsed = shipSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { orderId, carrier, notify } = parsed.data;
  const trackingNumber = parsed.data.trackingNumber || null;
  const supabase = await requireOrders();

  const { data: order, error: readErr } = await supabase
    .from("orders")
    .select(
      "id, payment_status, fulfillment_status, fulfillment_method, customer_email, customer_name, shipped_at, units!orders_unit_fk(size, products(brand, model, colorway))",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (readErr) return { ok: false, message: readErr.message };
  if (!order) return { ok: false, message: "Order not found." };
  if (order.payment_status !== "paid") {
    return { ok: false, message: "Only paid orders can be shipped (this one was refunded or isn't paid)." };
  }
  if (order.fulfillment_method === "pickup") {
    return { ok: false, message: "This is a pickup order — mark it ready for pickup instead." };
  }

  const { error } = await supabase
    .from("orders")
    .update({
      // Editing tracking on a delivered order keeps it delivered.
      fulfillment_status: order.fulfillment_status === "delivered" ? "delivered" : "shipped",
      carrier,
      tracking_number: trackingNumber,
      shipped_at: order.shipped_at ?? new Date().toISOString(),
    })
    .eq("id", orderId);
  if (error) return { ok: false, message: error.message };
  refresh();

  if (!notify) return { ok: true, message: "Marked shipped." };
  if (!order.customer_email) {
    return { ok: true, message: "Marked shipped — no customer email on file, so nothing was sent." };
  }

  const unit = (order as { units?: unknown }).units as
    | { size: string; products?: { brand: string; model: string; colorway: string | null } }
    | null;
  const p = unit?.products;
  const productTitle = p
    ? p.colorway
      ? `${p.brand} ${p.model} "${p.colorway}"`
      : `${p.brand} ${p.model}`
    : "Your order";

  const sent = await sendShippingNotification({
    to: order.customer_email,
    name: order.customer_name,
    productTitle,
    size: unit?.size ?? null,
    carrier: carrierLabel(carrier),
    trackingNumber,
    trackingUrl: trackingUrl(carrier, trackingNumber),
    orderId,
  });
  return {
    ok: true,
    message: sent
      ? `Marked shipped · customer emailed.`
      : "Marked shipped — but the email didn't send (check the Resend setup).",
  };
}

const statusSchema = z.object({
  orderId: z.string().uuid(),
  status: z.enum(["unfulfilled", "delivered"]),
});

/** Mark delivered, or undo back to "to ship" (clears carrier/tracking). */
export async function setOrderFulfillment(orderId: string, status: string): Promise<Result> {
  const parsed = statusSchema.safeParse({ orderId, status });
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireOrders();

  const patch =
    parsed.data.status === "delivered"
      ? { fulfillment_status: "delivered" as const, delivered_at: new Date().toISOString() }
      : {
          fulfillment_status: "unfulfilled" as const,
          carrier: null,
          tracking_number: null,
          shipped_at: null,
          delivered_at: null,
          ready_at: null,
        };

  // A handed-over pickup is final (its ID check is the dispute evidence).
  const { error } = await supabase
    .from("orders")
    .update(patch)
    .eq("id", parsed.data.orderId)
    .neq("fulfillment_status", "picked_up");
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// In-store pickup
// ---------------------------------------------------------------------------

/** Pair is boxed at the counter: mark ready and email the buyer. */
export async function markReadyForPickup(orderId: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(orderId);
  if (!parsed.success) return { ok: false, message: "Invalid order." };
  const supabase = await requireOrders();

  const { data: order, error } = await supabase
    .from("orders")
    .update({ fulfillment_status: "ready_for_pickup", ready_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("fulfillment_method", "pickup")
    .eq("payment_status", "paid")
    .in("fulfillment_status", ["unfulfilled", "packed", "ready_for_pickup"])
    .select("id, customer_email, customer_name, pickup_token, units!orders_unit_fk(size, products(brand, model, colorway))")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!order) return { ok: false, message: "Only paid pickup orders that haven't been handed over can be marked ready." };
  refresh();

  if (!order.customer_email) return { ok: true, message: "Marked ready — no email on file, so call them." };
  const unit = (order as { units?: unknown }).units as
    | { size: string; products?: { brand: string; model: string; colorway: string | null } }
    | null;
  const p = unit?.products;
  const sent = await sendPickupReady({
    to: order.customer_email,
    name: order.customer_name,
    productTitle: p ? `${p.brand} ${p.model}${p.colorway ? ` "${p.colorway}"` : ""}` : "Your order",
    size: unit?.size ?? null,
    orderId: order.id,
    pickupToken: order.pickup_token,
  });
  return {
    ok: true,
    message: sent ? "Marked ready · customer emailed." : "Marked ready — but the email didn't send (check the Resend setup).",
  };
}

const handOverSchema = z.object({
  orderId: z.string().uuid(),
  idName: z.string().trim().min(2, "Type the last name shown on the ID.").max(100),
  idMatches: z.literal(true, { message: "The ID must match the name on the card." }),
  note: z.string().trim().max(500).optional(),
});

/**
 * Hand a pickup over. Requires a photo-ID check matching the cardholder
 * (Payments & Fraud plan): who checked, the name on the ID and the time are
 * logged on the order as dispute evidence. The database refuses "picked up"
 * without them.
 */
export async function completePickup(input: unknown): Promise<Result> {
  const parsed = handOverSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  const supabase = await requireOrders();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Not signed in." };

  const { data, error } = await supabase
    .from("orders")
    .update({
      fulfillment_status: "picked_up",
      picked_up_at: new Date().toISOString(),
      pickup_checked_by: user.id,
      pickup_id_name: parsed.data.idName,
      pickup_id_matches: true,
      pickup_note: parsed.data.note || null,
    })
    .eq("id", parsed.data.orderId)
    .eq("fulfillment_method", "pickup")
    .eq("payment_status", "paid")
    .in("fulfillment_status", ["unfulfilled", "packed", "ready_for_pickup"])
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "This order can't be handed over (not a paid pickup, or already picked up)." };
  refresh();
  return { ok: true, message: "Handed over — ID check logged." };
}

/** Queue step: the pair is boxed (New -> Packed). Ship and pickup orders. */
export async function markOrderPacked(orderId: string, packed = true): Promise<Result> {
  const parsed = z.object({ orderId: z.string().uuid(), packed: z.boolean() }).safeParse({ orderId, packed });
  if (!parsed.success) return { ok: false, message: "Invalid order." };
  const supabase = await requireOrders();
  const { data, error } = await supabase
    .from("orders")
    .update(
      parsed.data.packed
        ? { fulfillment_status: "packed" as const, packed_at: new Date().toISOString() }
        : { fulfillment_status: "unfulfilled" as const, packed_at: null },
    )
    .eq("id", parsed.data.orderId)
    .eq("payment_status", "paid")
    .in("fulfillment_method", ["ship", "pickup"])
    .eq("fulfillment_status", parsed.data.packed ? "unfulfilled" : "packed")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "This order isn't at that step any more." };
  refresh();
  return { ok: true, message: parsed.data.packed ? "Packed." : "Moved back to New." };
}
