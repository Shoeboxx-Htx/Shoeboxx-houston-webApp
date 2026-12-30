"use server";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getSiteUrl } from "@/lib/env";
import { getShopSettings } from "@/lib/shop-settings";
import { RESERVATION_MINUTES } from "@/lib/constants";
import { loadSellableUnit } from "@/lib/shipping-rates";
import { createCheckoutSession, protectedCheckoutParams } from "@/lib/checkout-options";
import { closeOpenCheckout, rememberCheckout } from "@/lib/open-checkout";
import { pairTitle } from "@/lib/product-name";

export type HoldCheckoutResult = { ok: true; url: string } | { ok: false; error: string; soldOut?: boolean };

const schema = z.object({
  unitId: z.string().uuid(),
  /** When they plan to come (optional, must be inside the hold window). */
  pickupAt: z.string().datetime({ offset: true }).optional(),
});

/**
 * Paid hold (Site v2 phase 5): pay a deposit to hold a pair for pickup. The
 * pair is held for the 30-minute checkout like a purchase; the webhook turns
 * that into the paid hold (shop settings: deposit + hours). The deposit is
 * taken off the price at the register.
 */
export async function createHoldCheckoutAction(input: z.input<typeof schema>): Promise<HoldCheckoutResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const shop = await getShopSettings();
  if (!shop.holdsEnabled) return { ok: false, error: "Holds aren't offered right now." };

  const { unitId } = parsed.data;
  const pickupAt = parsed.data.pickupAt ? new Date(parsed.data.pickupAt) : null;
  const holdEnds = Date.now() + shop.holdHours * 3600 * 1000;
  if (pickupAt && (pickupAt.getTime() < Date.now() - 5 * 60 * 1000 || pickupAt.getTime() > holdEnds)) {
    return { ok: false, error: `Pick a time within the next ${shop.holdHours} hours.` };
  }

  // Their own abandoned checkout for this pair must not block them.
  await closeOpenCheckout(unitId);
  const sellable = await loadSellableUnit(unitId);
  if (!sellable) return { ok: false, soldOut: true, error: "Just sold — this pair was claimed moments ago." };
  const deposit = Math.min(shop.holdDepositUsd, sellable.priceUsd);

  const admin = createSupabaseAdminClient();
  const { data: holdId, error } = await admin.rpc("reserve_unit_hold", {
    p_unit_id: unitId,
    p_minutes: RESERVATION_MINUTES,
  });
  if (error) return { ok: false, error: "Couldn't start the hold. Try again." };
  if (!holdId) return { ok: false, soldOut: true, error: "Just sold — this pair was claimed moments ago." };

  const release = async () => {
    try {
      await admin.rpc("release_unit_hold", { p_unit_id: unitId, p_hold_id: holdId });
    } catch {
      /* lapses on its own */
    }
  };

  const { data: unit } = await admin.from("units").select("size, product_id").eq("id", unitId).maybeSingle();
  const { data: product } = unit
    ? await admin.from("products").select("brand, model, colorway, slug").eq("id", unit.product_id).maybeSingle()
    : { data: null };
  if (!unit || !product) {
    await release();
    return { ok: false, error: "This item is no longer available." };
  }

  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();
  const site = getSiteUrl();
  const title = pairTitle(product);
  const protection = await protectedCheckoutParams({
    amountUsd: deposit,
    submitMessage: `Deposit to hold this pair for ${shop.holdHours} hours. It counts toward the price at pickup. No-show: the pair goes back on sale and the deposit isn't refunded.`,
  });
  // A deposit isn't the sale yet: no Stripe Tax on it (tax is charged on the
  // full price at the register).
  const { automatic_tax: _tax, ...params } = protection.params;
  void _tax;

  try {
    const session = await createCheckoutSession({
      mode: "payment",
      ...params,
      expires_at: Math.floor(Date.now() / 1000) + RESERVATION_MINUTES * 60,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(deposit * 100),
            product_data: {
              name: `${shop.holdHours}-hour hold: ${title}`.slice(0, 250),
              description: `Size ${unit.size} · deposit toward the $${sellable.priceUsd.toFixed(2)} price · pickup at ${shop.name}`,
            },
          },
        },
      ],
      phone_number_collection: { enabled: true },
      client_reference_id: unitId,
      ...(user?.email ? { customer_email: user.email } : {}),
      metadata: {
        type: "hold",
        unit_id: unitId,
        product_id: unit.product_id,
        hold_id: holdId,
        hold_hours: String(shop.holdHours),
        price_at_hold: String(sellable.priceUsd),
        pickup_at: pickupAt ? pickupAt.toISOString() : "",
        customer_id: user?.id ?? "",
        ...protection.evidenceMetadata,
      },
      payment_intent_data: { metadata: { unit_id: unitId, hold_id: holdId, type: "hold" } },
      success_url: `${site}/checkout/success?session_id={CHECKOUT_SESSION_ID}&hold=1`,
      cancel_url: `${site}/checkout/cancel?to=${encodeURIComponent(`/product/${product.slug}`)}`,
    });
    if (!session.url) {
      await release();
      return { ok: false, error: "Couldn't start the hold. Try again." };
    }
    await rememberCheckout(session.id);
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("[hold] session create failed:", err);
    await release();
    return { ok: false, error: "Payment could not be started. Try again." };
  }
}
