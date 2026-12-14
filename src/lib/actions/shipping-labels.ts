"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { getShopSettings } from "@/lib/shop-settings";
import { shopAddressKnown } from "@/lib/shop";
import { shippoFromAddress } from "@/lib/shipping-rates";
import { SHIP_PACKAGES, THREE_DS_THRESHOLD_USD, CATEGORIES, type Category } from "@/lib/constants";
import { CARRIERS, type Carrier } from "@/lib/shipping";

/**
 * Buy a shipping label through Shippo from the order queue (Site v2 phase 5).
 * Re-rates the shipment at purchase time (rates expire) and buys the service
 * the customer paid for; signature confirmation is added at/over the 3DS
 * threshold (Payments & Fraud plan). Saves tracking + label on the order.
 */

export interface LabelRate {
  token: string;
  objectId: string;
  carrier: string;
  service: string;
  amount: number;
  days: number | null;
}

export type BuyLabelResult =
  | { ok: true; message: string; labelUrl: string; trackingNumber: string }
  | { ok: false; message: string; rates?: LabelRate[]; needsAddressConfirm?: boolean };

const schema = z.object({
  orderId: z.string().uuid(),
  /** Pick a different service than the one the customer paid for. */
  rateToken: z.string().max(120).optional(),
  /** Staff confirmed shipping a high-value order to an address that isn't the billing address. */
  confirmAddressMismatch: z.boolean().default(false),
});

const rateSchema = z.object({
  object_id: z.string(),
  amount: z.string(),
  currency: z.string(),
  provider: z.string(),
  servicelevel: z.object({ token: z.string(), name: z.string().nullish() }),
  estimated_days: z.number().nullish(),
});
const shipmentSchema = z.object({ rates: z.array(rateSchema) });
const transactionSchema = z.object({
  status: z.string(),
  object_id: z.string().optional(),
  tracking_number: z.string().nullish(),
  label_url: z.string().nullish(),
  messages: z.array(z.object({ text: z.string().nullish() }).passthrough()).nullish(),
});

type AddrFields = Record<string, string | null | undefined>;
type Addr = { name?: string | null; address?: AddrFields | null } | null;

function addrKey(a: Addr): string {
  const x = a?.address ?? {};
  return [x.line1, x.postal_code].map((v) => (v ?? "").toString().trim().toLowerCase().replace(/\s+/g, " ")).join("|");
}

function toCarrier(provider: string): Carrier {
  const p = provider.toLowerCase();
  if (p.includes("usps")) return "usps";
  if (p.includes("ups")) return "ups";
  if (p.includes("fedex")) return "fedex";
  if (p.includes("dhl")) return "dhl";
  return CARRIERS.includes(p as Carrier) ? (p as Carrier) : "other";
}

export async function buyShippingLabel(input: z.input<typeof schema>): Promise<BuyLabelResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireStaffPermission("manage_orders");
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const key = process.env.SHIPPO_API_KEY?.trim();
  if (!key) return { ok: false, message: "Shippo isn't set up (SHIPPO_API_KEY). Buy the label in Shippo and add tracking by hand." };
  const shop = await getShopSettings();
  if (!shopAddressKnown(shop)) return { ok: false, message: "Add the store address in Settings first (it's the ship-from address)." };

  const { data: order, error } = await supabase
    .from("orders")
    .select(
      "id, payment_status, fulfillment_method, fulfillment_status, shipping, billing_address, shipping_service, subtotal, amount, customer_email, customer_phone, label_url, units!orders_unit_fk(products(category))",
    )
    .eq("id", parsed.data.orderId)
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!order) return { ok: false, message: "Order not found." };
  if (order.payment_status !== "paid") return { ok: false, message: "Only paid orders can be shipped." };
  if (order.fulfillment_method !== "ship") return { ok: false, message: "This order isn't shipped." };
  if (order.label_url) return { ok: false, message: "A label was already bought for this order." };

  const ship = order.shipping as Addr;
  const to = ship?.address;
  if (!to?.line1 || !to.postal_code) return { ok: false, message: "This order has no complete shipping address." };

  const value = Number(order.subtotal ?? order.amount ?? 0);
  const signature = value >= THREE_DS_THRESHOLD_USD;
  // High-value: ship only to the billing address unless staff confirm.
  if (signature && !parsed.data.confirmAddressMismatch) {
    const billing = order.billing_address as AddrFields | null;
    if (billing && addrKey({ address: billing }) !== addrKey(ship)) {
      return {
        ok: false,
        needsAddressConfirm: true,
        message:
          "The shipping address doesn't match the card's billing address on a high-value order. Shipping elsewhere weakens a fraud dispute. Confirm with the customer first.",
      };
    }
  }

  const unit = (order as { units?: unknown }).units as { products?: { category?: string } } | null;
  const cat = (CATEGORIES as readonly string[]).includes(unit?.products?.category ?? "")
    ? (unit!.products!.category as Category)
    : "sneakers";
  const pkg = SHIP_PACKAGES[cat];
  const headers = { Authorization: `ShippoToken ${key}`, "Content-Type": "application/json" };

  // 1) Fresh rates.
  let rates: LabelRate[];
  try {
    const res = await fetch("https://api.goshippo.com/shipments/", {
      method: "POST",
      headers,
      body: JSON.stringify({
        address_from: shippoFromAddress(shop),
        address_to: {
          name: ship?.name ?? "Customer",
          street1: to.line1,
          street2: to.line2 || undefined,
          city: to.city,
          state: to.state,
          zip: to.postal_code,
          country: to.country || "US",
          email: order.customer_email || undefined,
          phone: order.customer_phone || undefined,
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
      signal: AbortSignal.timeout(15000),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[label] shipment failed", res.status, await res.text().catch(() => ""));
      return { ok: false, message: "Shippo couldn't rate this shipment. Check the address." };
    }
    const data = shipmentSchema.safeParse(await res.json().catch(() => null));
    if (!data.success) return { ok: false, message: "Unexpected answer from Shippo." };
    rates = data.data.rates
      .filter((r) => r.currency === "USD")
      .map((r) => ({
        token: `${r.provider}:${r.servicelevel.token}`.toLowerCase(),
        objectId: r.object_id,
        carrier: r.provider,
        service: r.servicelevel.name ?? r.servicelevel.token,
        amount: Math.round(Number(r.amount) * 100) / 100,
        days: r.estimated_days ?? null,
      }))
      .sort((a, b) => a.amount - b.amount);
  } catch (err) {
    console.error("[label] shipment request failed:", err);
    return { ok: false, message: "Couldn't reach Shippo. Try again." };
  }
  if (rates.length === 0) return { ok: false, message: "No carrier rates for this address." };

  // 2) The service the customer paid for, or the one staff picked.
  const paid = (order.shipping_service as { token?: string } | null)?.token?.toLowerCase();
  const wanted = parsed.data.rateToken?.toLowerCase() ?? paid;
  const rate = wanted ? rates.find((r) => r.token === wanted) : undefined;
  if (!rate) {
    return {
      ok: false,
      rates,
      message: paid
        ? "The service the customer chose isn't offered right now. Pick another."
        : "Pick a service for this label.",
    };
  }

  // 3) Buy it.
  let tx: z.infer<typeof transactionSchema>;
  try {
    const res = await fetch("https://api.goshippo.com/transactions/", {
      method: "POST",
      headers,
      body: JSON.stringify({ rate: rate.objectId, label_file_type: "PDF_4x6", async: false }),
      signal: AbortSignal.timeout(30000),
      cache: "no-store",
    });
    const parsedTx = transactionSchema.safeParse(await res.json().catch(() => null));
    if (!parsedTx.success) return { ok: false, message: "Unexpected answer from Shippo." };
    tx = parsedTx.data;
  } catch (err) {
    console.error("[label] transaction failed:", err);
    return { ok: false, message: "Couldn't buy the label. Check Shippo before trying again (to avoid paying twice)." };
  }
  if (tx.status !== "SUCCESS" || !tx.label_url || !tx.tracking_number) {
    const why = tx.messages?.map((m) => m.text).filter(Boolean).join(" ") || tx.status;
    return { ok: false, message: `Shippo didn't create the label: ${why}` };
  }

  const { error: upErr } = await supabase
    .from("orders")
    .update({
      label_url: tx.label_url,
      label_cost: rate.amount,
      label_carrier: rate.carrier,
      label_service: rate.service,
      label_signature: signature,
      shippo_transaction_id: tx.object_id ?? null,
      label_purchased_at: new Date().toISOString(),
      label_purchased_by: user?.id ?? null,
      carrier: toCarrier(rate.carrier),
      tracking_number: tx.tracking_number,
      ...(order.fulfillment_status === "unfulfilled" ? { fulfillment_status: "packed" as const, packed_at: new Date().toISOString() } : {}),
    })
    .eq("id", order.id);
  if (upErr) {
    console.error(`[label] bought ${tx.object_id} but couldn't save on order ${order.id}:`, upErr.message);
    return { ok: false, message: `Label bought (tracking ${tx.tracking_number}) but not saved on the order — copy it from Shippo.` };
  }
  revalidatePath("/admin/orders");
  return {
    ok: true,
    labelUrl: tx.label_url,
    trackingNumber: tx.tracking_number,
    message: `Label bought · ${rate.carrier} ${rate.service} · $${rate.amount.toFixed(2)}${signature ? " · signature required" : ""}. Print it, then mark shipped.`,
  };
}
