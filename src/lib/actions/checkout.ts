"use server";

import { z } from "zod";
import type Stripe from "stripe";
import { getStripe } from "@/lib/stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCheckoutFlags, getSiteUrl } from "@/lib/env";
import { RESERVATION_MINUTES } from "@/lib/constants";
import { getShopSettings } from "@/lib/shop-settings";
import { resolveImageUrl } from "@/lib/images";
import { createCheckoutSession, protectedCheckoutParams } from "@/lib/checkout-options";
import { closeOpenCheckout, rememberCheckout } from "@/lib/open-checkout";
import {
  getShippingQuotes,
  loadSellableUnit,
  shipToSchema,
  type ShippingQuote,
} from "@/lib/shipping-rates";
import { offerUnlocks } from "@/lib/hunt/matching";
import { currentShopper, ensureAnonId } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";
import {
  customerIdForUser,
  getCreditBalance,
  reserveCredit,
  usdToCents,
  voidCreditHold,
} from "@/lib/credit/ledger";
import { finishCreditOrder } from "@/lib/credit/orders";
import { attributeOrderToStory, readStoryCode } from "@/lib/stories/attribution";
import { pairTitle } from "@/lib/product-name";

export type CheckoutResult =
  | { ok: true; url: string }
  | { ok: false; error: string; soldOut?: boolean; requote?: boolean };

const schema = z.object({
  unitId: z.string().uuid(),
  /** Hunt List private link: unlocks a pair still in its early-access window. */
  huntToken: z.string().max(80).optional(),
  /** Spend the signed-in customer's store credit on this order (0030). */
  useCredit: z.boolean().optional(),
  fulfillment: z.discriminatedUnion("method", [
    z.object({ method: z.literal("pickup") }),
    z.object({ method: z.literal("ship"), to: shipToSchema, token: z.string().min(3).max(120) }),
  ]),
});

export type CheckoutInput = z.input<typeof schema>;

/**
 * Start an instant Buy-Now checkout for a single unit, for in-store pickup or
 * shipping at a live carrier rate.
 * 1) Shipping: re-quote server-side and use the buyer's chosen speed, so the
 *    price can't be tampered with in the browser.
 * 2) Atomically reserve the unit (reserve_unit_hold handles the race + lazy
 *    expiry) and get a hold token.
 * 3) Create a Stripe Checkout Session whose expiry matches the hold window.
 * The sale is only confirmed later, in the webhook.
 */
export async function createCheckoutAction(input: CheckoutInput): Promise<CheckoutResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { unitId, fulfillment, huntToken, useCredit } = parsed.data;
  const offerHash = await offerUnlocks(huntToken, unitId);

  // They backed out of paying for this pair and are trying again: end that
  // checkout first, or their own hold would tell them it "just sold".
  await closeOpenCheckout(unitId);

  // 1) Shipping quote (before holding the pair, so a slow carrier API never
  //    keeps it off the market).
  let shipQuote: ShippingQuote | null = null;
  if (fulfillment.method === "ship") {
    const sellable = await loadSellableUnit(unitId, huntToken);
    if (!sellable) {
      return { ok: false, soldOut: true, error: "Just sold — this pair was claimed moments ago." };
    }
    const quotes = await getShippingQuotes({
      to: fulfillment.to,
      category: sellable.category,
      orderValueUsd: sellable.priceUsd,
    });
    if (!quotes.ok) return { ok: false, error: quotes.error };
    shipQuote = quotes.quotes.find((q) => q.token === fulfillment.token) ?? null;
    if (!shipQuote) {
      return { ok: false, requote: true, error: "Shipping prices just updated — pick your speed again." };
    }
  }

  // reserve_unit_hold is service_role-only, so the public can't hold units
  // directly through the REST API — only via this action.
  const admin = createSupabaseAdminClient();

  // 2) Race-safe reservation. The hold token ties this hold to this checkout,
  //    so releasing/confirming can never touch a later buyer's hold (0013).
  const { data: holdId, error: reserveErr } = await admin.rpc("reserve_unit_hold", {
    p_unit_id: unitId,
    p_minutes: RESERVATION_MINUTES,
    p_offer_token_hash: offerHash,
  });
  if (reserveErr) return { ok: false, error: "Could not start checkout. Try again." };
  if (!holdId) {
    return {
      ok: false,
      soldOut: true,
      error: "Just sold — this pair was claimed moments ago.",
    };
  }

  // Read the (now reserved) unit + product server-side for the line item.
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

  // Who's buying (for their profile). Best-effort, never blocks checkout.
  let anonId: string | null = null;
  let shopperCustomerId: string | null = null;
  try {
    anonId = await ensureAnonId();
    shopperCustomerId = (await currentShopper()).customerId;
  } catch {
    /* profile linking is optional */
  }

  const site = getSiteUrl();

  // Store credit (0030). Only for a signed-in customer: credit belongs to a
  // person, so it's never spent on the strength of a cookie alone.
  const priceCents = usdToCents(Number(unit.asking_price));
  const pickupOrder = fulfillment.method === "pickup";
  let credit: { entryId: string; amountCents: number } | null = null;
  if (useCredit && user) {
    try {
      const creditCustomerId = await customerIdForUser(user.id);
      if (creditCustomerId) {
        // Credit covers the whole pickup order (pair + sales tax): no Stripe.
        if (pickupOrder) {
          const flags = getCheckoutFlags();
          const taxRate = (await getShopSettings()).salesTaxRate;
          const taxCents = flags.automaticTax ? Math.round(priceCents * taxRate) : 0;
          const balance = await getCreditBalance(creditCustomerId);
          if (balance.spendableCents >= priceCents + taxCents) {
            const { data: orderId, error: creditErr } = await admin.rpc("complete_credit_order", {
              p_unit_id: unitId,
              p_hold_id: holdId,
              p_customer_id: creditCustomerId,
              p_user_id: user.id,
              p_subtotal_cents: priceCents,
              p_tax_cents: taxCents,
              p_email: user.email ?? null,
              p_name: null,
              p_phone: null,
            });
            if (creditErr || !orderId) {
              await releaseReservation(unitId, holdId);
              return { ok: false, error: "Couldn't use your store credit. Try again." };
            }
            await finishCreditOrder({
              orderId,
              unitId,
              customerId: creditCustomerId,
              anonId,
              email: user.email ?? null,
            });
            await attributeOrderToStory(orderId, await readStoryCode());
            return { ok: true, url: `${site}/checkout/success?paid=credit` };
          }
        }
        // Partial credit: Stripe needs at least $0.50 left to charge on a
        // pickup order (shipping orders always have the postage left).
        const maxCents = pickupOrder ? priceCents - 50 : priceCents;
        if (maxCents > 0) {
          credit = await reserveCredit({
            customerId: creditCustomerId,
            maxCents,
            // Outlives the Checkout Session (and its webhook) a little.
            minutes: RESERVATION_MINUTES + 15,
            note: "Online checkout",
          });
        }
      }
    } catch (err) {
      console.error("[checkout] store credit failed:", err);
      await voidCreditHold(credit?.entryId);
      await releaseReservation(unitId, holdId);
      return { ok: false, error: "Couldn't use your store credit. Try again." };
    }
  }

  const heroUrl = resolveImageUrl(product.hero_images?.[0]);
  const title = pairTitle(product);
  const stripe = getStripe();
  const pickup = fulfillment.method === "pickup";
  const shop = await getShopSettings();
  const protection = await protectedCheckoutParams({
    amountUsd: Number(unit.asking_price),
    submitMessage: pickup
      ? `In-store pickup in ${shop.city} — bring a photo ID matching the card. All sales final; one-of-one item.`
      : "All sales final — no refunds or returns. This is a one-of-one item.",
  });
  const taxBehavior = protection.automaticTax ? { tax_behavior: "exclusive" as const } : {};

  try {
    // Shipping: a Stripe customer carrying the quoted address pre-fills
    // Checkout's shipping form, and Stripe Tax uses the shipping address.
    let shippingParams: Partial<Stripe.Checkout.SessionCreateParams> = {};
    if (fulfillment.method === "ship" && shipQuote) {
      const to = fulfillment.to;
      const customer = await stripe.customers.create({
        name: to.name,
        ...(user?.email ? { email: user.email } : {}),
        shipping: {
          name: to.name,
          address: {
            line1: to.street1,
            line2: to.street2 || undefined,
            city: to.city,
            state: to.state,
            postal_code: to.zip,
            country: "US",
          },
        },
        metadata: { source: "checkout", unit_id: unitId },
      });
      shippingParams = {
        customer: customer.id,
        customer_update: { shipping: "auto", name: "auto", address: "auto" },
        shipping_address_collection: { allowed_countries: ["US"] },
        shipping_options: [
          {
            shipping_rate_data: {
              type: "fixed_amount",
              fixed_amount: { amount: Math.round(shipQuote.amountUsd * 100), currency: "usd" },
              display_name: `${shipQuote.carrier} ${shipQuote.service}${shipQuote.signature ? " · signature required" : ""}`.slice(0, 100),
              ...(shipQuote.days
                ? {
                    delivery_estimate: {
                      minimum: { unit: "business_day" as const, value: shipQuote.days },
                      maximum: { unit: "business_day" as const, value: shipQuote.days + 1 },
                    },
                  }
                : {}),
              ...(protection.automaticTax
                ? { tax_behavior: "exclusive" as const, tax_code: "txcd_92010001" }
                : {}),
            },
          },
        ],
      };
    }

    // Store credit -> a one-time coupon for exactly the reserved amount.
    let couponId: string | null = null;
    if (credit) {
      const coupon = await stripe.coupons.create({
        amount_off: credit.amountCents,
        currency: "usd",
        duration: "once",
        max_redemptions: 1,
        name: "Store credit",
        metadata: { credit_entry_id: credit.entryId, unit_id: unitId },
      });
      couponId = coupon.id;
    }

    const session = await createCheckoutSession({
      mode: "payment",
      ...(couponId ? { discounts: [{ coupon: couponId }] } : {}),
      // Card only, billing address, Terms checkbox, 3DS over the threshold,
      // Stripe Tax when enabled (src/lib/checkout-options.ts).
      ...protection.params,
      ...shippingParams,
      // Session expiry == reservation hold, so they lapse together.
      expires_at: Math.floor(Date.now() / 1000) + RESERVATION_MINUTES * 60,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(Number(unit.asking_price) * 100),
            ...taxBehavior,
            product_data: {
              name: title,
              description: `Size ${unit.size} · ${unit.condition_grade} · ${pickup ? "in-store pickup" : "shipped"}`,
              ...(heroUrl && heroUrl.startsWith("https://")
                ? { images: [heroUrl] }
                : {}),
            },
          },
        },
      ],
      phone_number_collection: { enabled: true },
      client_reference_id: unitId,
      ...(!shippingParams.customer && user?.email ? { customer_email: user.email } : {}),
      metadata: {
        unit_id: unitId,
        product_id: unit.product_id,
        product_slug: product.slug,
        customer_id: user?.id ?? "",
        anon_id: anonId ?? "",
        hunt_offer: offerHash ?? "",
        hold_id: holdId,
        fulfillment: fulfillment.method,
        story_code: (await readStoryCode()) ?? "",
        ...(credit
          ? { credit_entry_id: credit.entryId, credit_cents: String(credit.amountCents), credit_coupon: couponId ?? "" }
          : {}),
        ...(shipQuote && fulfillment.method === "ship"
          ? {
              ship_service: JSON.stringify({
                token: shipQuote.token,
                carrier: shipQuote.carrier,
                service: shipQuote.service,
                speed: shipQuote.speed,
                days: shipQuote.days,
                amount: shipQuote.amountUsd,
                signature: shipQuote.signature,
              }).slice(0, 500),
              ship_quoted_zip: fulfillment.to.zip.slice(0, 5),
            }
          : {}),
        ...protection.evidenceMetadata,
      },
      payment_intent_data: {
        metadata: { unit_id: unitId, product_id: unit.product_id, hold_id: holdId },
      },
      success_url: `${site}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/checkout/cancel?to=${encodeURIComponent(
        offerHash && huntToken ? `/hunt/${huntToken}` : `/product/${product.slug}`,
      )}`,
    });

    if (credit) {
      await admin.rpc("attach_credit_session", { p_entry_id: credit.entryId, p_session_id: session.id });
    }

    if (!session.url) {
      await voidCreditHold(credit?.entryId);
      await releaseReservation(unitId, holdId);
      return { ok: false, error: "Could not start checkout. Try again." };
    }
    await rememberCheckout(session.id);
    await logCustomerEvent({
      type: "checkout_start",
      customerId: shopperCustomerId,
      anonId,
      productId: unit.product_id,
      unitId,
      size: unit.size,
      brand: product.brand,
      props: { method: fulfillment.method },
    });
    return { ok: true, url: session.url };
  } catch (err) {
    console.error("[checkout] session create failed:", err);
    // Stripe failed — free the hold (and any credit) so nothing is stuck.
    await voidCreditHold(credit?.entryId);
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
