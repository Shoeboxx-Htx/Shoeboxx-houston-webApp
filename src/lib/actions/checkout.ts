"use server";

import { z } from "zod";
import { getStripe } from "@/lib/stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/env";
import { RESERVATION_MINUTES } from "@/lib/constants";
import { resolveImageUrl } from "@/lib/images";
import { protectedCheckoutParams } from "@/lib/checkout-options";

export type CheckoutResult =
  | { ok: true; url: string }
  | { ok: false; error: string; soldOut?: boolean };

const schema = z.object({ unitId: z.string().uuid() });

/**
 * Start an instant Buy-Now checkout for a single unit.
 * 1) Atomically reserve the unit (reserve_unit handles the race + lazy expiry).
 * 2) Create a Stripe Checkout Session whose expiry matches the hold window.
 * The sale is only confirmed later, in the webhook. If the reserve fails, the
 * unit just sold to someone else — we say so cleanly.
 */
export async function createCheckoutAction(input: {
  unitId: string;
}): Promise<CheckoutResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { unitId } = parsed.data;

  // reserve_unit is service_role-only (0007), so the public can't hold units
  // directly through the REST API — only via this action.
  const admin = createSupabaseAdminClient();

  // 1) Race-safe reservation. The hold token ties this hold to this checkout,
  //    so releasing/confirming can never touch a later buyer's hold (0013).
  const { data: holdId, error: reserveErr } = await admin.rpc("reserve_unit_hold", {
    p_unit_id: unitId,
    p_minutes: RESERVATION_MINUTES,
  });
  if (reserveErr) return { ok: false, error: "Could not start checkout. Try again." };
  if (!holdId) {
    return {
      ok: false,
      soldOut: true,
      error: "Just sold — this pair was claimed moments ago.",
    };
  }

  // 2) Read the (now reserved) unit + product server-side for the line item.
  const { data: unit } = await admin
    .from("units")
    .select("id, size, condition_grade, asking_price, product_id")
    .eq("id", unitId)
    .maybeSingle();
  if (!unit) {
    await releaseReservation(unitId, holdId);
    return { ok: false, error: "This item is no longer available." };
  }
  const { data: product } = await admin
    .from("products")
    .select("brand, model, colorway, slug, hero_images")
    .eq("id", unit.product_id)
    .maybeSingle();
  if (!product) {
    await releaseReservation(unitId, holdId);
    return { ok: false, error: "This item is no longer available." };
  }

  // Link the buyer to their account if they're signed in.
  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();

  const site = getSiteUrl();
  const heroUrl = resolveImageUrl(product.hero_images?.[0]);
  const title = product.colorway
    ? `${product.brand} ${product.model} "${product.colorway}"`
    : `${product.brand} ${product.model}`;
  const stripe = getStripe();
  const protection = await protectedCheckoutParams({
    amountUsd: Number(unit.asking_price),
    submitMessage:
      "All sales are final — no refunds or returns. This is a one-of-one item.",
  });

  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      // Card only, billing address, Terms checkbox, 3DS over the threshold,
      // Stripe Tax when enabled (src/lib/checkout-options.ts).
      ...protection.params,
      // Session expiry == reservation hold, so they lapse together.
      expires_at: Math.floor(Date.now() / 1000) + RESERVATION_MINUTES * 60,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(Number(unit.asking_price) * 100),
            product_data: {
              name: title,
              description: `Size ${unit.size} · ${unit.condition_grade}`,
              ...(heroUrl && heroUrl.startsWith("https://")
                ? { images: [heroUrl] }
                : {}),
            },
          },
        },
      ],
      shipping_address_collection: { allowed_countries: ["US"] },
      phone_number_collection: { enabled: true },
      client_reference_id: unitId,
      ...(user?.email ? { customer_email: user.email } : {}),
      metadata: {
        unit_id: unitId,
        product_id: unit.product_id,
        product_slug: product.slug,
        customer_id: user?.id ?? "",
        hold_id: holdId,
        ...protection.evidenceMetadata,
      },
      payment_intent_data: {
        metadata: { unit_id: unitId, product_id: unit.product_id, hold_id: holdId },
      },
      success_url: `${site}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/product/${product.slug}?canceled=1`,
    });

    if (!session.url) {
      await releaseReservation(unitId, holdId);
      return { ok: false, error: "Could not start checkout. Try again." };
    }
    return { ok: true, url: session.url };
  } catch {
    // Stripe failed — free the hold so the unit isn't stuck reserved.
    await releaseReservation(unitId, holdId);
    return { ok: false, error: "Payment could not be started. Try again." };
  }
}

/** Best-effort release of the hold we just placed (only if it's still ours). */
async function releaseReservation(unitId: string, holdId: string) {
  try {
    const admin = createSupabaseAdminClient();
    await admin.rpc("release_unit_hold", { p_unit_id: unitId, p_hold_id: holdId });
  } catch {
    // swallow — the reservation will lapse on its own.
  }
}
