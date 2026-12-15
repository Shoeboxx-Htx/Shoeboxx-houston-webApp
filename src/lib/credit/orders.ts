import "server-only";
import { revalidateTag } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CATALOG_TAG } from "@/lib/queries/products";
import { sendOrderConfirmation } from "@/lib/email/resend";
import { closeHuntsForPurchase } from "@/lib/hunt/matching";
import { logCustomerEvent } from "@/lib/customers/events";

/**
 * After an order paid entirely with store credit (complete_credit_order):
 * the same follow-up the Stripe webhook does for card orders — freeze the
 * item snapshot, close the buyer's matching Hunt List entries, log the
 * purchase, refresh the catalog and email the confirmation. Never throws.
 */
export async function finishCreditOrder(opts: {
  orderId: string;
  unitId: string;
  customerId: string;
  anonId: string | null;
  email: string | null;
}) {
  const admin = createSupabaseAdminClient();
  revalidateTag(CATALOG_TAG, "max");
  try {
    const { data: unit } = await admin
      .from("units")
      .select("size, condition_grade, condition_notes, unit_photos, asking_price, product_id")
      .eq("id", opts.unitId)
      .maybeSingle();
    const { data: product } = unit
      ? await admin
          .from("products")
          .select("brand, model, colorway, style_code, slug")
          .eq("id", unit.product_id)
          .maybeSingle()
      : { data: null };

    if (unit && product) {
      await admin
        .from("orders")
        .update({
          item_snapshot: {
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
          },
        })
        .eq("id", opts.orderId);
    }

    if (opts.anonId) {
      await admin.rpc("link_anon_to_customer", { p_anon_id: opts.anonId, p_customer_id: opts.customerId });
    }
    await closeHuntsForPurchase(opts.customerId, unit?.product_id ?? null, unit?.size ?? null);
    await logCustomerEvent({
      type: "purchase",
      customerId: opts.customerId,
      productId: unit?.product_id ?? null,
      unitId: opts.unitId,
      size: unit?.size ?? null,
      brand: product?.brand ?? null,
      props: { channel: "online", fulfillment: "pickup", paid_with: "store_credit" },
    });

    if (opts.email && unit && product) {
      const { data: order } = await admin.from("orders").select("amount").eq("id", opts.orderId).maybeSingle();
      await sendOrderConfirmation({
        to: opts.email,
        productTitle: product.colorway
          ? `${product.brand} ${product.model} "${product.colorway}"`
          : `${product.brand} ${product.model}`,
        size: unit.size,
        conditionGrade: unit.condition_grade,
        amount: Number(order?.amount ?? 0),
        orderId: opts.orderId,
        fulfillment: "pickup",
      });
    }
  } catch (err) {
    console.error(`[credit] follow-up for order ${opts.orderId} failed:`, err);
  }
}
