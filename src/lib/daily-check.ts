import "server-only";
import type Stripe from "stripe";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import type { InStoreMethod, RegisterCloseoutRow } from "@/lib/types/database";
import { pairName } from "@/lib/product-name";

/**
 * Daily register check (Site v2 phase 4): in-store sales logged in the admin
 * vs. what Stripe actually charged, plus cash counted vs. expected.
 */

/** UTC start/end of a calendar date in a time zone. */
export function zonedDayRange(date: string, timeZone: string): { start: Date; end: Date } {
  const [y, m, d] = date.split("-").map(Number);
  const startUtcGuess = Date.UTC(y, m - 1, d, 0, 0, 0);
  const offsetAt = (t: number) => {
    // Offset = local wall time (read in the zone) minus UTC, at instant t.
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(t));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return asUtc - t;
  };
  const start = startUtcGuess - offsetAt(startUtcGuess);
  const nextGuess = Date.UTC(y, m - 1, d + 1, 0, 0, 0);
  const end = nextGuess - offsetAt(nextGuess);
  return { start: new Date(start), end: new Date(end) };
}

export interface RegisterSale {
  id: string;
  created_at: string;
  method: InStoreMethod;
  price: number;
  tax_amount: number;
  deposit_applied: number;
  total: number;
  stripe_payment_intent: string | null;
  reference: string | null;
  receipt: string | null;
  voided: boolean;
  void_reason: string | null;
  item: string;
  unitId: string | null;
}

export type ChargeMatch =
  | "online_order"
  | "in_store_qr"
  | "hold_deposit"
  | "preorder"
  | "tap_sale"
  | "unmatched";

export interface RegisterCharge {
  id: string;
  paymentIntent: string | null;
  created: string;
  amount: number;
  refunded: number;
  last4: string | null;
  brand: string | null;
  wallet: string | null;
  description: string | null;
  match: ChargeMatch;
  /** For tap_sale: the sale it's linked to. */
  saleId: string | null;
}

export interface RegisterDay {
  date: string;
  sales: RegisterSale[];
  totals: { cash: number; tap: number; qr: number; tax: number; count: number };
  charges: RegisterCharge[] | null;
  stripeError: string | null;
  closeout: RegisterCloseoutRow | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function getRegisterDay(date: string, timeZone: string): Promise<RegisterDay> {
  const supabase = await createSupabaseServerClient();
  const [{ data: rows }, { data: closeout }] = await Promise.all([
    supabase
      .from("in_store_sales")
      .select(
        "id, created_at, method, price, tax_amount, deposit_applied, total, stripe_payment_intent, reference, receipt_phone, receipt_email, voided_at, void_reason, unit_id, product_id",
      )
      .eq("business_date", date)
      .order("created_at", { ascending: true }),
    supabase.from("register_closeouts").select("*").eq("business_date", date).maybeSingle(),
  ]);

  const unitIds = [...new Set((rows ?? []).map((r) => r.unit_id).filter((x): x is string => !!x))];
  const productIds = [...new Set((rows ?? []).map((r) => r.product_id).filter((x): x is string => !!x))];
  const [{ data: units }, { data: products }] = await Promise.all([
    unitIds.length ? supabase.from("units").select("id, size").in("id", unitIds) : Promise.resolve({ data: [] as { id: string; size: string }[] }),
    productIds.length
      ? supabase.from("products").select("id, brand, model").in("id", productIds)
      : Promise.resolve({ data: [] as { id: string; brand: string; model: string }[] }),
  ]);
  const sizeOf = new Map((units ?? []).map((u) => [u.id, u.size]));
  const prodOf = new Map((products ?? []).map((p) => [p.id, pairName(p)]));

  const sales: RegisterSale[] = (rows ?? []).map((r) => ({
    id: r.id,
    created_at: r.created_at,
    method: r.method,
    price: Number(r.price),
    tax_amount: Number(r.tax_amount),
    deposit_applied: Number(r.deposit_applied),
    total: Number(r.total),
    stripe_payment_intent: r.stripe_payment_intent,
    reference: r.reference,
    receipt: r.receipt_email ?? r.receipt_phone,
    voided: !!r.voided_at,
    void_reason: r.void_reason,
    item: `${r.product_id ? (prodOf.get(r.product_id) ?? "Item") : "Item"}${r.unit_id && sizeOf.get(r.unit_id) ? ` · ${sizeOf.get(r.unit_id)}` : ""}`,
    unitId: r.unit_id,
  }));

  const live = sales.filter((s) => !s.voided);
  const totals = {
    cash: round2(live.filter((s) => s.method === "cash").reduce((a, s) => a + s.total, 0)),
    tap: round2(live.filter((s) => s.method === "tap").reduce((a, s) => a + s.total, 0)),
    qr: round2(live.filter((s) => s.method === "qr_checkout").reduce((a, s) => a + s.total, 0)),
    tax: round2(live.reduce((a, s) => a + s.tax_amount, 0)),
    count: live.length,
  };

  let charges: RegisterCharge[] | null = null;
  let stripeError: string | null = null;
  try {
    charges = await stripeChargesFor(date, timeZone, live);
  } catch (err) {
    console.error("[register] stripe charges failed:", err);
    stripeError = "Couldn't load today's Stripe charges (check the Stripe key).";
  }

  return { date, sales, totals, charges, stripeError, closeout: closeout ?? null };
}

/** Every Stripe charge on the store's calendar day, classified. */
async function stripeChargesFor(date: string, timeZone: string, sales: RegisterSale[]): Promise<RegisterCharge[]> {
  const { start, end } = zonedDayRange(date, timeZone);
  const stripe = getStripe();
  const list: Stripe.Charge[] = [];
  for await (const c of stripe.charges.list({
    created: { gte: Math.floor(start.getTime() / 1000), lt: Math.floor(end.getTime() / 1000) },
    limit: 100,
  })) {
    if (c.status === "succeeded") list.push(c);
    if (list.length >= 500) break;
  }
  const pis = list
    .map((c) => (typeof c.payment_intent === "string" ? c.payment_intent : (c.payment_intent?.id ?? null)))
    .filter((x): x is string => !!x);

  // Which of these payments the app already knows about. Classification only
  // (no customer data leaves the server).
  const known = new Map<string, ChargeMatch>();
  const tapByPi = new Map<string, string>();
  for (const s of sales) {
    if (s.method === "tap" && s.stripe_payment_intent) tapByPi.set(s.stripe_payment_intent, s.id);
  }
  if (pis.length) {
    const admin = createSupabaseAdminClient();
    const [{ data: orders }, { data: holds }, { data: pre }] = await Promise.all([
      admin.from("orders").select("stripe_payment_intent, fulfillment_method").in("stripe_payment_intent", pis),
      admin.from("unit_holds").select("stripe_payment_intent").in("stripe_payment_intent", pis),
      admin.from("preorders").select("stripe_payment_intent").in("stripe_payment_intent", pis),
    ]);
    for (const o of orders ?? [])
      if (o.stripe_payment_intent) known.set(o.stripe_payment_intent, o.fulfillment_method === "in_store" ? "in_store_qr" : "online_order");
    for (const h of holds ?? []) if (h.stripe_payment_intent) known.set(h.stripe_payment_intent, "hold_deposit");
    for (const p of pre ?? []) if (p.stripe_payment_intent) known.set(p.stripe_payment_intent, "preorder");
  }

  return list.map((c) => {
    const pi = typeof c.payment_intent === "string" ? c.payment_intent : (c.payment_intent?.id ?? null);
    const card = c.payment_method_details?.card ?? c.payment_method_details?.card_present ?? null;
    const tapSale = pi ? tapByPi.get(pi) : undefined;
    return {
      id: c.id,
      paymentIntent: pi,
      created: new Date(c.created * 1000).toISOString(),
      amount: c.amount / 100,
      refunded: c.amount_refunded / 100,
      last4: card?.last4 ?? null,
      brand: card?.brand ?? null,
      wallet: c.payment_method_details?.card?.wallet?.type ?? null,
      description: c.description,
      match: tapSale ? "tap_sale" : pi ? (known.get(pi) ?? "unmatched") : "unmatched",
      saleId: tapSale ?? null,
    };
  });
}
