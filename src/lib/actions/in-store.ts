"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireStaffPermission, refreshCaches } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getStripe } from "@/lib/stripe";
import { getSiteUrl } from "@/lib/env";
import { getShopSettings } from "@/lib/shop-settings";
import { salesTax } from "@/lib/shop";
import { RESERVATION_MINUTES } from "@/lib/constants";
import { normalizePhone, formatPhone } from "@/lib/customers/phone";
import { logCustomerEvent } from "@/lib/customers/events";
import { closeHuntsForPurchase } from "@/lib/hunt/matching";
import { resolveScanCode, type ScanResolution } from "@/lib/scan/resolve";
import { normalizeGtin } from "@/lib/scan/gtin";
import { protectedCheckoutParams } from "@/lib/checkout-options";
import { resolveImageUrl } from "@/lib/images";
import { qrDataUrl } from "@/lib/qr";
import { sendInStoreReceipt } from "@/lib/email/resend";
import { sendSms, smsConfigured } from "@/lib/sms";

type Result = { ok: boolean; message?: string };

function productTitle(p: { brand: string; model: string; colorway: string | null }) {
  return p.colorway ? `${p.brand} ${p.model} "${p.colorway}"` : `${p.brand} ${p.model}`;
}

function money(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

/** "(713) 555-0100" or "a@b.co" -> { email, phone }, or an error. */
function parseContact(raw: string | null | undefined):
  | { ok: true; email: string | null; phone: string | null }
  | { ok: false; message: string } {
  const contact = raw?.trim() ?? "";
  if (!contact) return { ok: true, email: null, phone: null };
  if (contact.includes("@")) {
    const email = contact.toLowerCase();
    if (!z.string().email().safeParse(email).success) return { ok: false, message: "That email doesn't look right." };
    return { ok: true, email, phone: null };
  }
  const phone = normalizePhone(contact);
  if (!phone) return { ok: false, message: "Enter a valid phone number or email (or leave it blank)." };
  return { ok: true, email: null, phone };
}

// ---------------------------------------------------------------------------
// Scanning
// ---------------------------------------------------------------------------

export interface ScanUnitSummary {
  id: string;
  size: string;
  condition_grade: string;
  asking_price: number;
  status: string;
  label_code: string;
  location: string | null;
}

export type ScanActionResult =
  | { ok: true; resolution: ScanResolution; product?: { id: string; title: string }; units?: ScanUnitSummary[] }
  | { ok: false; message: string };

/** Resolve a scanned code (camera, Bluetooth scanner or typed). Any staff. */
export async function resolveScanAction(code: string): Promise<ScanActionResult> {
  const parsed = z.string().trim().min(3).max(300).safeParse(code);
  if (!parsed.success) return { ok: false, message: "Nothing to look up." };
  const supabase = await requireAdmin();
  const resolution = await resolveScanCode(parsed.data);
  if (resolution.kind !== "gtin") return { ok: true, resolution };

  // A box barcode: show the matching pairs in stock (and the product).
  const [{ data: product }, { data: units }] = await Promise.all([
    supabase.from("products").select("id, brand, model, colorway").eq("id", resolution.productId).maybeSingle(),
    supabase
      .from("units")
      .select("id, size, condition_grade, asking_price, status, label_code, location")
      .eq("product_id", resolution.productId)
      .in("status", ["available", "reserved"])
      .order("size"),
  ]);
  const list = (units ?? []).filter((u) => !resolution.size || u.size === resolution.size);
  return {
    ok: true,
    resolution,
    product: product ? { id: product.id, title: productTitle(product) } : undefined,
    units: list.map((u) => ({ ...u, asking_price: Number(u.asking_price) })),
  };
}

// ---------------------------------------------------------------------------
// GTIN / UPC per product
// ---------------------------------------------------------------------------

export async function addProductGtin(input: { productId: string; gtin: string; size?: string | null }): Promise<Result> {
  const parsed = z
    .object({
      productId: z.string().uuid(),
      gtin: z.string().trim().min(8).max(20),
      size: z.string().trim().max(20).nullable().optional(),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const gtin = normalizeGtin(parsed.data.gtin);
  if (!gtin) return { ok: false, message: "That isn't a valid UPC/EAN barcode number (check digit doesn't match)." };
  const supabase = await requireStaffPermission("manage_inventory");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { error } = await supabase.from("product_gtins").insert({
    gtin,
    product_id: parsed.data.productId,
    size: parsed.data.size || null,
    created_by: user?.id ?? null,
  });
  if (error) {
    if (error.code === "23505") return { ok: false, message: "That barcode is already linked to a product." };
    return { ok: false, message: error.message };
  }
  revalidatePath(`/admin/products/${parsed.data.productId}`);
  return { ok: true, message: "Barcode linked." };
}

export async function removeProductGtin(gtin: string): Promise<Result> {
  const g = z.string().regex(/^\d{14}$/).safeParse(gtin);
  if (!g.success) return { ok: false, message: "Invalid barcode." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { error } = await supabase.from("product_gtins").delete().eq("gtin", g.data);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin", "layout");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Staff unit actions: edit price, move
// ---------------------------------------------------------------------------

export async function setUnitPrice(unitId: string, price: number): Promise<Result> {
  const parsed = z.object({ unitId: z.string().uuid(), price: z.coerce.number().positive().max(100000) }).safeParse({ unitId, price });
  if (!parsed.success) return { ok: false, message: "Enter a price above $0." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { data, error } = await supabase
    .from("units")
    .update({ asking_price: Math.round(parsed.data.price * 100) / 100 })
    .eq("id", parsed.data.unitId)
    .in("status", ["available", "reserved"])
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Only pairs that are still for sale can be repriced." };
  refreshCaches();
  revalidatePath(`/admin/units/${parsed.data.unitId}`);
  return { ok: true, message: `Price set to ${money(parsed.data.price)}.` };
}

export async function setUnitLocation(unitId: string, location: string): Promise<Result> {
  const parsed = z.object({ unitId: z.string().uuid(), location: z.string().trim().max(60) }).safeParse({ unitId, location });
  if (!parsed.success) return { ok: false, message: "Location is up to 60 characters." };
  const supabase = await requireStaffPermission("manage_inventory");
  const { error } = await supabase
    .from("units")
    .update({ location: parsed.data.location || null })
    .eq("id", parsed.data.unitId);
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/admin/units/${parsed.data.unitId}`);
  return { ok: true, message: parsed.data.location ? `Moved to ${parsed.data.location}.` : "Location cleared." };
}

// ---------------------------------------------------------------------------
// Selling: tap (Stripe Dashboard app) or cash
// ---------------------------------------------------------------------------

const recordSchema = z.object({
  unitId: z.string().uuid(),
  method: z.enum(["tap", "cash"]),
  /** Pre-tax sale price; null = the asking price (or the held price). */
  price: z.coerce.number().min(0).max(100000).nullable().optional(),
  addTax: z.boolean().default(true),
  reference: z.string().trim().max(120).optional(),
  contact: z.string().trim().max(120).optional(),
  overrideOnlineHold: z.boolean().default(false),
});

export type RecordSaleResult =
  | { ok: true; saleId: string; message: string }
  | { ok: false; message: string; heldOnline?: boolean };

/**
 * Log an in-store sale paid by tap (Stripe Dashboard app) or cash. Atomic and
 * race-safe in the database (record_in_store_sale). A paid hold on the pair is
 * completed and its deposit counted. An optional phone/email links the sale to
 * the customer's profile and sends them a receipt.
 */
export async function recordInStoreSaleAction(input: z.input<typeof recordSchema>): Promise<RecordSaleResult> {
  const parsed = recordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  const v = parsed.data;
  const contact = parseContact(v.contact);
  if (!contact.ok) return { ok: false, message: contact.message };

  const supabase = await requireStaffPermission("mark_sold");
  const shop = await getShopSettings();

  const { data: unit } = await supabase
    .from("units")
    .select("id, product_id, size, condition_grade, asking_price, status, hold_id, reserved_until")
    .eq("id", v.unitId)
    .maybeSingle();
  if (!unit) return { ok: false, message: "Pair not found." };
  if (unit.status === "sold") return { ok: false, message: "This pair is already sold." };
  if (unit.status === "removed") return { ok: false, message: "This pair was removed from inventory." };

  // A paid (or staff) hold on this pair is completed by this sale.
  const { data: hold } = unit.hold_id
    ? await supabase
        .from("unit_holds")
        .select("id, hold_id, deposit, price_at_hold, customer_id, customer_email, customer_phone")
        .eq("unit_id", unit.id)
        .eq("hold_id", unit.hold_id)
        .eq("status", "active")
        .maybeSingle()
    : { data: null };

  const basePrice = v.price ?? (hold ? Number(hold.price_at_hold) : Number(unit.asking_price));
  const tax = v.addTax ? salesTax(basePrice, shop.salesTaxRate) : 0;
  const deposit = hold ? Number(hold.deposit) : 0;

  // Customer profile (privileged write, like checkout): typed contact first,
  // else whoever placed the hold.
  const admin = createSupabaseAdminClient();
  let customerId: string | null = hold?.customer_id ?? null;
  if (contact.email || contact.phone) {
    const { data } = await admin.rpc("upsert_customer", {
      p_email: contact.email,
      p_phone: contact.phone,
      p_source: "in_store",
    });
    customerId = data ?? customerId;
  }

  const { data: saleId, error } = await supabase.rpc("record_in_store_sale", {
    p_unit_id: unit.id,
    p_method: v.method,
    p_price: v.price ?? (hold ? Number(hold.price_at_hold) : null),
    p_tax: tax,
    p_reference: v.reference || null,
    p_customer_id: customerId,
    p_receipt_phone: contact.phone,
    p_receipt_email: contact.email,
    p_override_online_hold: v.overrideOnlineHold,
    p_hold_id: hold?.hold_id ?? null,
    p_deposit_applied: deposit,
  });
  if (error) return { ok: false, message: error.message };
  if (!saleId) {
    const { data: now } = await supabase.from("units").select("status, reserved_until").eq("id", unit.id).maybeSingle();
    if (now?.status === "reserved" && now.reserved_until && new Date(now.reserved_until) > new Date()) {
      return {
        ok: false,
        heldOnline: true,
        message:
          "Someone is checking out this pair online right now. Wait a few minutes, or sell it anyway — if they finish paying, their payment is refunded automatically.",
      };
    }
    return { ok: false, message: "This pair couldn't be sold (it may have just sold)." };
  }

  if (hold) {
    await admin
      .from("unit_holds")
      .update({ status: "completed", completed_at: new Date().toISOString(), sale_id: saleId })
      .eq("id", hold.id);
  }

  const total = Math.max(basePrice + tax - deposit, 0);
  const { data: product } = await admin
    .from("products")
    .select("brand, model, colorway")
    .eq("id", unit.product_id)
    .maybeSingle();

  // Profile + Hunt List bookkeeping (best-effort).
  if (customerId) {
    await logCustomerEvent({
      type: "purchase",
      customerId,
      productId: unit.product_id,
      unitId: unit.id,
      size: unit.size,
      brand: product?.brand ?? null,
      props: { channel: "in_store", method: v.method },
    });
    try {
      await closeHuntsForPurchase(customerId, unit.product_id, unit.size);
    } catch {
      /* best-effort */
    }
  }

  // Receipt.
  const receiptEmail = contact.email ?? (contact.phone ? null : (hold?.customer_email ?? null));
  const receiptPhone = contact.phone;
  let receipt = "";
  if (product && (receiptEmail || receiptPhone)) {
    const title = productTitle(product);
    let sent = false;
    if (receiptEmail) {
      sent = await sendInStoreReceipt({
        to: receiptEmail,
        productTitle: title,
        size: unit.size,
        conditionGrade: unit.condition_grade,
        price: basePrice,
        tax,
        depositApplied: deposit,
        total,
        method: v.method,
        saleId,
      });
    } else if (receiptPhone && smsConfigured()) {
      sent = await sendSms(
        receiptPhone,
        `${shop.name} receipt #${saleId.slice(0, 8).toUpperCase()}: ${title}, size ${unit.size}. Paid ${money(total)} (${v.method === "cash" ? "cash" : "card"}). All sales final. Thank you!`,
      );
    }
    if (sent) {
      await admin.from("in_store_sales").update({ receipt_sent_at: new Date().toISOString() }).eq("id", saleId);
      receipt = receiptEmail ? ` Receipt emailed.` : ` Receipt texted to ${formatPhone(receiptPhone)}.`;
    } else if (receiptPhone && !smsConfigured()) {
      receipt = " Saved to their profile (texting isn't set up, so no receipt was sent).";
    }
  }

  refreshCaches();
  revalidatePath("/admin/daily-check");
  return {
    ok: true,
    saleId,
    message: `Sold · ${money(total)} ${v.method === "cash" ? "cash" : "by tap"}${deposit > 0 ? ` (after ${money(deposit)} deposit)` : ""}.${receipt}`,
  };
}

// ---------------------------------------------------------------------------
// Selling: customer scans a QR and pays on their own phone (Stripe Checkout)
// ---------------------------------------------------------------------------

export type StartCheckoutResult =
  | { ok: true; sessionId: string; url: string; qr: string; amountDue: number; expiresAt: string }
  | { ok: false; message: string };

/**
 * Staff tap "Sell in store": hold the pair, create a Checkout Session for it
 * and show its QR. The customer scans it and pays (Apple Pay / card). The
 * webhook marks the pair sold, records the in-store sale and links the
 * customer by the email/phone they enter.
 */
export async function startInStoreCheckout(input: { unitId: string; price?: number | null }): Promise<StartCheckoutResult> {
  const parsed = z
    .object({ unitId: z.string().uuid(), price: z.coerce.number().positive().max(100000).nullable().optional() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireStaffPermission("mark_sold");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const admin = createSupabaseAdminClient();
  const shop = await getShopSettings();

  const { data: unit } = await admin
    .from("units")
    .select("id, product_id, size, condition_grade, asking_price, status, hold_id")
    .eq("id", parsed.data.unitId)
    .maybeSingle();
  if (!unit) return { ok: false, message: "Pair not found." };

  // Completing a paid/staff hold: reuse that hold (it stays if they bail).
  const { data: hold } = unit.hold_id
    ? await admin
        .from("unit_holds")
        .select("id, hold_id, deposit, price_at_hold, expires_at")
        .eq("unit_id", unit.id)
        .eq("hold_id", unit.hold_id)
        .eq("status", "active")
        .maybeSingle()
    : { data: null };
  const holdActive = !!hold && unit.status === "reserved" && new Date(hold.expires_at) > new Date();

  let holdId: string;
  if (holdActive && hold?.hold_id) {
    holdId = hold.hold_id;
  } else {
    const { data, error } = await admin.rpc("reserve_unit_hold_instore", {
      p_unit_id: unit.id,
      p_minutes: RESERVATION_MINUTES,
    });
    if (error) return { ok: false, message: "Couldn't hold the pair. Try again." };
    if (!data) {
      return {
        ok: false,
        message:
          unit.status === "sold"
            ? "This pair is already sold."
            : "This pair is on hold (someone may be checking out online). Try again in a few minutes, or log the sale by tap or cash.",
      };
    }
    holdId = data;
  }

  const basePrice = parsed.data.price ?? (holdActive && hold ? Number(hold.price_at_hold) : Number(unit.asking_price));
  const deposit = holdActive && hold ? Number(hold.deposit) : 0;
  const amountDue = Math.round((basePrice - deposit) * 100) / 100;
  if (amountDue < 0.5) {
    if (!holdActive) await admin.rpc("release_unit_hold", { p_unit_id: unit.id, p_hold_id: holdId });
    return { ok: false, message: "Nothing left to pay by card — log it as cash instead." };
  }

  const { data: product } = await admin
    .from("products")
    .select("brand, model, colorway, slug, hero_images")
    .eq("id", unit.product_id)
    .maybeSingle();
  if (!product) {
    if (!holdActive) await admin.rpc("release_unit_hold", { p_unit_id: unit.id, p_hold_id: holdId });
    return { ok: false, message: "Product not found." };
  }

  const site = getSiteUrl();
  const title = productTitle(product);
  const heroUrl = resolveImageUrl(product.hero_images?.[0]);
  const protection = await protectedCheckoutParams({
    amountUsd: amountDue,
    submitMessage: `In-store purchase at ${shop.name}. All sales final; one-of-one item.`,
  });
  const expiresAt = new Date(Date.now() + RESERVATION_MINUTES * 60 * 1000);

  try {
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      ...protection.params,
      expires_at: Math.floor(expiresAt.getTime() / 1000),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(amountDue * 100),
            ...(protection.automaticTax ? { tax_behavior: "exclusive" as const } : {}),
            product_data: {
              name: title,
              description: `Size ${unit.size} · ${unit.condition_grade} · in store${deposit > 0 ? ` · ${money(deposit)} deposit already paid` : ""}`,
              ...(heroUrl && heroUrl.startsWith("https://") ? { images: [heroUrl] } : {}),
            },
          },
        },
      ],
      phone_number_collection: { enabled: true },
      client_reference_id: unit.id,
      metadata: {
        unit_id: unit.id,
        product_id: unit.product_id,
        product_slug: product.slug,
        hold_id: holdId,
        channel: "in_store",
        fulfillment: "in_store",
        staff_id: user?.id ?? "",
        keep_hold: holdActive ? "1" : "",
        paid_hold_row: holdActive && hold ? hold.id : "",
        deposit_applied: deposit > 0 ? String(deposit) : "",
        sale_price: String(basePrice),
      },
      payment_intent_data: {
        metadata: { unit_id: unit.id, product_id: unit.product_id, hold_id: holdId, channel: "in_store" },
      },
      success_url: `${site}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/u/${unit.id}`,
    });
    if (!session.url) throw new Error("no session url");
    return {
      ok: true,
      sessionId: session.id,
      url: session.url,
      qr: await qrDataUrl(session.url),
      amountDue,
      expiresAt: expiresAt.toISOString(),
    };
  } catch (err) {
    console.error("[in-store] checkout create failed:", err);
    if (!holdActive) await admin.rpc("release_unit_hold", { p_unit_id: unit.id, p_hold_id: holdId });
    return { ok: false, message: "Couldn't start the payment. Check the Stripe setup and try again." };
  }
}

export type InStoreCheckoutStatus =
  | { ok: true; status: "open" | "paid" | "expired"; email?: string | null }
  | { ok: false; message: string };

/** Polled by the staff screen while the customer pays. */
export async function inStoreCheckoutStatus(sessionId: string): Promise<InStoreCheckoutStatus> {
  const id = z.string().regex(/^cs_[A-Za-z0-9_]+$/).safeParse(sessionId);
  if (!id.success) return { ok: false, message: "Invalid session." };
  await requireStaffPermission("mark_sold");
  try {
    const s = await getStripe().checkout.sessions.retrieve(id.data);
    if (s.metadata?.channel !== "in_store") return { ok: false, message: "Not an in-store checkout." };
    if (s.status === "complete" && s.payment_status === "paid") {
      return { ok: true, status: "paid", email: s.customer_details?.email ?? null };
    }
    if (s.status === "expired") return { ok: true, status: "expired" };
    return { ok: true, status: "open" };
  } catch {
    return { ok: false, message: "Couldn't reach Stripe." };
  }
}

/** Staff cancel the QR (customer changed their mind): the pair goes back on sale. */
export async function cancelInStoreCheckout(sessionId: string): Promise<Result> {
  const id = z.string().regex(/^cs_[A-Za-z0-9_]+$/).safeParse(sessionId);
  if (!id.success) return { ok: false, message: "Invalid session." };
  await requireStaffPermission("mark_sold");
  const stripe = getStripe();
  try {
    const s = await stripe.checkout.sessions.retrieve(id.data);
    if (s.metadata?.channel !== "in_store") return { ok: false, message: "Not an in-store checkout." };
    if (s.status === "complete") return { ok: false, message: "Already paid — it can't be canceled." };
    if (s.status === "open") await stripe.checkout.sessions.expire(id.data);
    // The webhook also releases it; do it now so the pair is free immediately.
    const unitId = s.metadata?.unit_id;
    const holdId = s.metadata?.hold_id;
    if (unitId && holdId && s.metadata?.keep_hold !== "1") {
      await createSupabaseAdminClient().rpc("release_unit_hold", { p_unit_id: unitId, p_hold_id: holdId });
    }
    refreshCaches();
    return { ok: true, message: "Canceled. The pair is back on sale." };
  } catch (err) {
    console.error("[in-store] cancel failed:", err);
    return { ok: false, message: "Couldn't cancel. It will expire on its own in 30 minutes." };
  }
}

// ---------------------------------------------------------------------------
// Holds placed by staff (no deposit) and releasing holds
// ---------------------------------------------------------------------------

const staffHoldSchema = z.object({
  unitId: z.string().uuid(),
  hours: z.coerce.number().int().min(1).max(72),
  name: z.string().trim().max(120).optional(),
  contact: z.string().trim().max(120).optional(),
  note: z.string().trim().max(500).optional(),
});

/** Hold a pair for a customer (e.g. they'll be back after work). mark_sold. */
export async function staffHoldAction(input: z.input<typeof staffHoldSchema>): Promise<Result> {
  const parsed = staffHoldSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  const v = parsed.data;
  const contact = parseContact(v.contact);
  if (!contact.ok) return { ok: false, message: contact.message };
  await requireStaffPermission("mark_sold");
  const admin = createSupabaseAdminClient();

  const { data: holdId, error } = await admin.rpc("reserve_unit_hold_instore", { p_unit_id: v.unitId, p_minutes: 30 });
  if (error) return { ok: false, message: error.message };
  if (!holdId) return { ok: false, message: "This pair isn't available to hold (sold, removed or already on hold)." };

  const until = new Date(Date.now() + v.hours * 3600 * 1000).toISOString();
  const { data: extended } = await admin.rpc("extend_unit_hold", { p_unit_id: v.unitId, p_hold_id: holdId, p_until: until });
  if (!extended) return { ok: false, message: "Couldn't hold the pair. Try again." };

  const { data: unit } = await admin.from("units").select("product_id, asking_price").eq("id", v.unitId).maybeSingle();
  let customerId: string | null = null;
  if (contact.email || contact.phone) {
    const { data } = await admin.rpc("upsert_customer", {
      p_email: contact.email,
      p_phone: contact.phone,
      p_name: v.name || null,
      p_source: "in_store",
    });
    customerId = data ?? null;
  }
  const { error: insErr } = await admin.from("unit_holds").insert({
    unit_id: v.unitId,
    product_id: unit?.product_id ?? null,
    customer_id: customerId,
    customer_name: v.name || null,
    customer_email: contact.email,
    customer_phone: contact.phone,
    deposit: 0,
    price_at_hold: Number(unit?.asking_price ?? 0),
    hold_id: holdId,
    expires_at: until,
    staff_note: v.note || null,
  });
  if (insErr) {
    await admin.rpc("release_unit_hold", { p_unit_id: v.unitId, p_hold_id: holdId });
    return { ok: false, message: insErr.message };
  }
  refreshCaches();
  revalidatePath(`/admin/units/${v.unitId}`);
  return { ok: true, message: `On hold for ${v.hours} hour${v.hours === 1 ? "" : "s"}.` };
}

/** Release a hold early (customer canceled). The pair goes back on sale. */
export async function releaseHoldAction(holdRowId: string): Promise<Result> {
  const id = z.string().uuid().safeParse(holdRowId);
  if (!id.success) return { ok: false, message: "Invalid hold." };
  const supabase = await requireAdmin();
  const { data, error } = await supabase.rpc("release_paid_hold", { p_hold_row: id.data });
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "That hold already ended." };
  refreshCaches();
  revalidatePath("/admin/orders");
  return { ok: true, message: "Hold released. The pair is back on sale." };
}
