"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { sendShippingNotification } from "@/lib/email/resend";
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
      "id, payment_status, fulfillment_status, customer_email, customer_name, shipped_at, units!orders_unit_fk(size, products(brand, model, colorway))",
    )
    .eq("id", orderId)
    .maybeSingle();
  if (readErr) return { ok: false, message: readErr.message };
  if (!order) return { ok: false, message: "Order not found." };
  if (order.payment_status !== "paid") {
    return { ok: false, message: "Only paid orders can be shipped (this one was refunded or isn't paid)." };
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
        };

  const { error } = await supabase.from("orders").update(patch).eq("id", parsed.data.orderId);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}
