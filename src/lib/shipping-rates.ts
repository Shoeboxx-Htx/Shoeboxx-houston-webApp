import "server-only";
import { z } from "zod";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { offerUnlocks } from "@/lib/hunt/matching";
import {
  SHIP_PACKAGES,
  THREE_DS_THRESHOLD_USD,
  type Category,
} from "@/lib/constants";
import { getShopSettings } from "@/lib/shop-settings";
import { shopAddressKnown, type ShopSettings } from "@/lib/shop";

/** A US ship-to address as the buyer enters it on the product page. */
export const shipToSchema = z.object({
  name: z.string().trim().min(2, "Enter the name for the package.").max(100),
  street1: z.string().trim().min(3, "Enter a street address.").max(120),
  street2: z.string().trim().max(120).optional().default(""),
  city: z.string().trim().min(2, "Enter a city.").max(80),
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use the 2-letter state (e.g. TX)."),
  zip: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/, "Enter a 5-digit ZIP code."),
});
export type ShipTo = z.infer<typeof shipToSchema>;

export type ShippingSpeed = "overnight" | "express" | "standard" | "economy";

export const SPEED_LABELS: Record<ShippingSpeed, string> = {
  overnight: "Overnight",
  express: "2-day",
  standard: "Standard",
  economy: "Economy",
};

/** One shipping choice shown to the buyer (cheapest carrier service per speed). */
export interface ShippingQuote {
  /** Stable selection key: `${carrier}:${servicelevel}` — re-quoted at checkout. */
  token: string;
  speed: ShippingSpeed;
  carrier: string;
  service: string;
  amountUsd: number;
  /** Estimated business days in transit, when the carrier gives one. */
  days: number | null;
  terms: string | null;
  /** Signature on delivery is included (orders at/over the 3DS threshold). */
  signature: boolean;
}

export type QuoteResult =
  | { ok: true; quotes: ShippingQuote[]; source: "carrier" | "fallback" }
  | { ok: false; error: string };

function speedFor(days: number | null): ShippingSpeed {
  if (days == null) return "standard";
  if (days <= 1) return "overnight";
  if (days <= 2) return "express";
  if (days <= 4) return "standard";
  return "economy";
}

const SPEED_ORDER: ShippingSpeed[] = ["economy", "standard", "express", "overnight"];

/** Keep the cheapest service for each speed, cheapest-speed first. */
export function pickPerSpeed(quotes: ShippingQuote[]): ShippingQuote[] {
  const best = new Map<ShippingSpeed, ShippingQuote>();
  for (const q of quotes) {
    const cur = best.get(q.speed);
    if (!cur || q.amountUsd < cur.amountUsd) best.set(q.speed, q);
  }
  return SPEED_ORDER.filter((s) => best.has(s)).map((s) => best.get(s)!);
}

/**
 * Live carrier rates by weight, size, distance and speed (Shippo). Signature
 * confirmation is added for orders at or above the 3DS threshold, so its cost
 * is in the quote. Without SHIPPO_API_KEY, a flat test table is used only if
 * SHIPPING_FALLBACK_RATES=true (development); otherwise shipping is unavailable
 * and the buyer is pointed to pickup.
 */
export async function getShippingQuotes(input: {
  to: ShipTo;
  category: Category;
  orderValueUsd: number;
}): Promise<QuoteResult> {
  const signature = input.orderValueUsd >= THREE_DS_THRESHOLD_USD;
  const key = process.env.SHIPPO_API_KEY?.trim();

  if (!key) {
    if (process.env.SHIPPING_FALLBACK_RATES === "true") {
      return { ok: true, quotes: fallbackQuotes(signature), source: "fallback" };
    }
    return {
      ok: false,
      error: "Shipping quotes aren't available right now. Choose in-store pickup or message us.",
    };
  }
  const shop = await getShopSettings();
  if (!shopAddressKnown(shop)) {
    return { ok: false, error: "Shipping isn't set up yet. Choose in-store pickup or message us." };
  }

  const pkg = SHIP_PACKAGES[input.category];
  let res: Response;
  try {
    res = await fetch("https://api.goshippo.com/shipments/", {
      method: "POST",
      headers: {
        Authorization: `ShippoToken ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        address_from: shippoFromAddress(shop),
        address_to: {
          name: input.to.name,
          street1: input.to.street1,
          street2: input.to.street2 || undefined,
          city: input.to.city,
          state: input.to.state,
          zip: input.to.zip,
          country: "US",
        },
        parcels: [
          {
            length: String(pkg.lengthIn),
            width: String(pkg.widthIn),
            height: String(pkg.heightIn),
            distance_unit: "in",
            weight: String(pkg.weightLb),
            mass_unit: "lb",
          },
        ],
        ...(signature ? { extra: { signature_confirmation: "STANDARD" } } : {}),
        async: false,
      }),
      signal: AbortSignal.timeout(12000),
      cache: "no-store",
    });
  } catch (err) {
    console.error("[shipping] rate request failed:", err);
    return { ok: false, error: "Couldn't reach the carriers. Try again, or choose pickup." };
  }
  if (!res.ok) {
    console.error("[shipping] rate request status", res.status, await res.text().catch(() => ""));
    return { ok: false, error: "Couldn't get shipping rates for that address. Check it and try again." };
  }

  const parsed = shippoShipmentSchema.safeParse(await res.json().catch(() => null));
  if (!parsed.success) {
    console.error("[shipping] unexpected rate response", parsed.error.issues[0]);
    return { ok: false, error: "Couldn't get shipping rates. Try again, or choose pickup." };
  }

  const quotes: ShippingQuote[] = parsed.data.rates
    .filter((r) => r.currency === "USD")
    .map((r) => ({
      token: `${r.provider}:${r.servicelevel.token}`.toLowerCase(),
      speed: speedFor(r.estimated_days ?? null),
      carrier: r.provider,
      service: r.servicelevel.name ?? r.servicelevel.token,
      amountUsd: Math.round(Number(r.amount) * 100) / 100,
      days: r.estimated_days ?? null,
      terms: r.duration_terms ?? null,
      signature,
    }))
    .filter((q) => Number.isFinite(q.amountUsd) && q.amountUsd > 0);

  if (quotes.length === 0) {
    return { ok: false, error: "No carrier delivers to that address. Check it, or choose pickup." };
  }
  return { ok: true, quotes: pickPerSpeed(quotes), source: "carrier" };
}

/** The store as Shippo's ship-from address. */
export function shippoFromAddress(shop: ShopSettings) {
  return {
    name: shop.name,
    street1: shop.street1,
    street2: shop.street2 || undefined,
    city: shop.city,
    state: shop.state,
    zip: shop.zip,
    country: shop.country,
    phone: shop.phone || undefined,
    email: shop.email || undefined,
  };
}

const shippoShipmentSchema = z.object({
  rates: z.array(
    z.object({
      amount: z.string(),
      currency: z.string(),
      provider: z.string(),
      servicelevel: z.object({ token: z.string(), name: z.string().nullish() }),
      estimated_days: z.number().nullish(),
      duration_terms: z.string().nullish(),
    }),
  ),
});

/** Development-only flat table (SHIPPING_FALLBACK_RATES=true). */
function fallbackQuotes(signature: boolean): ShippingQuote[] {
  const sig = signature ? 4 : 0;
  return [
    { token: "test:ground", speed: "economy", carrier: "Test", service: "Ground", amountUsd: 12 + sig, days: 5, terms: null, signature },
    { token: "test:priority", speed: "standard", carrier: "Test", service: "Priority", amountUsd: 18 + sig, days: 3, terms: null, signature },
    { token: "test:2day", speed: "express", carrier: "Test", service: "2-Day", amountUsd: 32 + sig, days: 2, terms: null, signature },
    { token: "test:overnight", speed: "overnight", carrier: "Test", service: "Overnight", amountUsd: 65 + sig, days: 1, terms: null, signature },
  ];
}

/** The pair's public price + category, only while it's for sale. */
export async function loadSellableUnit(
  unitId: string,
  huntToken?: string | null,
): Promise<{ priceUsd: number; category: Category } | null> {
  // A Hunt List early-access pair is hidden from the public views until its
  // window ends; a valid private link unlocks it.
  if (huntToken && (await offerUnlocks(huntToken, unitId))) {
    const admin = createSupabaseAdminClient();
    const { data: u } = await admin
      .from("units")
      .select("product_id, asking_price, status")
      .eq("id", unitId)
      .maybeSingle();
    if (!u || u.status !== "available") return null;
    const { data: p } = await admin.from("products").select("category, status").eq("id", u.product_id).maybeSingle();
    if (!p || p.status !== "live") return null;
    return { priceUsd: Number(u.asking_price), category: p.category };
  }
  const supabase = createSupabasePublicClient();
  const { data: unit } = await supabase
    .from("units_public")
    .select("product_id, asking_price, status")
    .eq("id", unitId)
    .maybeSingle();
  if (!unit || unit.status !== "available" || unit.asking_price == null) return null;
  const { data: product } = await supabase
    .from("products_public")
    .select("category, status")
    .eq("id", unit.product_id)
    .maybeSingle();
  if (!product || product.status !== "live") return null;
  return { priceUsd: Number(unit.asking_price), category: product.category };
}

