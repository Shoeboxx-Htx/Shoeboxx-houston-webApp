"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CONDITION_GRADES, TRADE_IN_OFFER_DAYS } from "@/lib/constants";
import { normalizePhone } from "@/lib/customers/phone";
import { getSiteUrl } from "@/lib/env";
import { hashOfferToken, newOfferToken } from "@/lib/trade-ins/tokens";
import { sendTradeOffer } from "@/lib/email/trade-in-emails";

export interface TradeInActionResult {
  ok: boolean;
  message?: string;
  id?: string;
  /** The private offer link (shown to staff when there's no email to send it to). */
  link?: string;
  emailed?: boolean;
}

const uuid = z.string().uuid();

function refresh() {
  revalidatePath("/admin/trade-ins");
  revalidatePath("/admin/credit");
}

async function staffId() {
  const supabase = await requireStaffPermission("manage_credit");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user?.id ?? null;
}

/** Start a trade-in from a Sell/Trade offer in the Inbox (idempotent). */
export async function startTradeInFromInquiryAction(inquiryId: string): Promise<TradeInActionResult> {
  if (!uuid.safeParse(inquiryId).success) return { ok: false, message: "Invalid offer." };
  await staffId();
  const admin = createSupabaseAdminClient();

  const { data: existing } = await admin.from("trade_ins").select("id").eq("inquiry_id", inquiryId).maybeSingle();
  if (existing) return { ok: true, id: existing.id };

  const { data: inq } = await admin
    .from("inquiries")
    .select("id, type, name, email, phone, item")
    .eq("id", inquiryId)
    .maybeSingle();
  if (!inq || inq.type === "contact") return { ok: false, message: "That isn't a sell/trade offer." };

  const { data: customerId } = await admin.rpc("upsert_customer", {
    p_email: inq.email,
    p_phone: inq.phone ? normalizePhone(inq.phone) : null,
    p_name: inq.name,
    p_source: "signup",
  });

  const { data: row, error } = await admin
    .from("trade_ins")
    .insert({ inquiry_id: inq.id, customer_id: customerId ?? null, item_text: inq.item?.slice(0, 500) ?? null })
    .select("id")
    .single();
  if (error) {
    // Raced with another click: return the row that won.
    const { data: again } = await admin.from("trade_ins").select("id").eq("inquiry_id", inquiryId).maybeSingle();
    if (again) return { ok: true, id: again.id };
    return { ok: false, message: "Couldn't start the trade-in." };
  }
  refresh();
  return { ok: true, id: row.id };
}

const counterSchema = z.object({
  phone: z.string().trim().max(30).optional(),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  name: z.string().trim().max(120).optional(),
  item: z.string().trim().min(2, "Describe the pair.").max(500),
});

/** Start a trade-in at the counter for a walk-in customer. */
export async function startCounterTradeInAction(input: unknown): Promise<TradeInActionResult> {
  const parsed = counterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { ok: false, message: "Enter a valid phone number." };
  if (!phone && !parsed.data.email) return { ok: false, message: "Enter a phone number or email (credit needs a customer)." };
  await staffId();
  const admin = createSupabaseAdminClient();
  const { data: customerId } = await admin.rpc("upsert_customer", {
    p_email: parsed.data.email || null,
    p_phone: phone,
    p_name: parsed.data.name || null,
    p_source: "in_store",
  });
  if (!customerId) return { ok: false, message: "Couldn't find or create that customer." };
  const { data, error } = await admin
    .from("trade_ins")
    .insert({ customer_id: customerId, item_text: parsed.data.item })
    .select("id")
    .single();
  if (error) return { ok: false, message: "Couldn't start the trade-in." };
  refresh();
  return { ok: true, id: data.id };
}

const detailsSchema = z.object({
  id: uuid,
  brand: z.string().trim().max(60).optional(),
  model: z.string().trim().max(120).optional(),
  styleCode: z.string().trim().max(40).optional(),
  size: z.string().trim().max(20).optional(),
  condition: z.enum(CONDITION_GRADES).optional().or(z.literal("")),
  internalNote: z.string().trim().max(2000).optional(),
});

/** Structured details (used by the offer calculator and when listing it). */
export async function saveTradeInDetailsAction(input: unknown): Promise<TradeInActionResult> {
  const parsed = detailsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  await staffId();
  const d = parsed.data;
  const { error } = await createSupabaseAdminClient()
    .from("trade_ins")
    .update({
      brand: d.brand || null,
      model: d.model || null,
      style_code: d.styleCode || null,
      size: d.size || null,
      condition_grade: d.condition || null,
      internal_note: d.internalNote || null,
    })
    .eq("id", d.id)
    .in("status", ["draft", "offered", "accepted"]);
  if (error) return { ok: false, message: "Couldn't save." };
  refresh();
  return { ok: true };
}

const offerSchema = z
  .object({
    id: uuid,
    cash: z.coerce.number().min(0).max(100_000).optional(),
    credit: z.coerce.number().min(0).max(100_000).optional(),
    note: z.string().trim().max(1000).optional(),
    days: z.coerce.number().int().min(1).max(30).default(TRADE_IN_OFFER_DAYS),
  })
  .refine((o) => (o.cash ?? 0) > 0 || (o.credit ?? 0) > 0, "Enter a cash or credit amount.");

/**
 * Send (or re-send with new numbers) the offer: a fresh private link each
 * time, so an older email can't accept outdated numbers.
 */
export async function sendTradeOfferAction(input: unknown): Promise<TradeInActionResult> {
  const parsed = offerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the offer." };
  const by = await staffId();
  const { id, cash, credit, note, days } = parsed.data;
  const admin = createSupabaseAdminClient();

  const { data: t } = await admin
    .from("trade_ins")
    .select("id, status, customer_id, inquiry_id, item_text, brand, model, size")
    .eq("id", id)
    .maybeSingle();
  if (!t) return { ok: false, message: "Trade-in not found." };
  if (!["draft", "offered", "expired", "declined"].includes(t.status)) {
    return { ok: false, message: "This trade-in was already answered." };
  }
  if ((credit ?? 0) > 0 && !t.customer_id) return { ok: false, message: "Credit needs a customer on file." };

  const token = newOfferToken();
  const expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  const { error } = await admin
    .from("trade_ins")
    .update({
      status: "offered",
      cash_offer: cash && cash > 0 ? cash : null,
      credit_offer: credit && credit > 0 ? credit : null,
      note: note || null,
      token_hash: hashOfferToken(token),
      offered_at: new Date().toISOString(),
      expires_at: expiresAt,
      offered_by: by,
    })
    .eq("id", id);
  if (error) return { ok: false, message: "Couldn't save the offer." };

  const link = `${getSiteUrl()}/trade-in/${token}`;

  // Who to email: the inquiry's email, else the customer's.
  let to: string | null = null;
  let name = "there";
  if (t.inquiry_id) {
    const { data: inq } = await admin.from("inquiries").select("email, name").eq("id", t.inquiry_id).maybeSingle();
    to = inq?.email ?? null;
    name = inq?.name ?? name;
  }
  if (!to && t.customer_id) {
    const { data: c } = await admin.from("customers").select("email, full_name").eq("id", t.customer_id).maybeSingle();
    to = c?.email ?? null;
    name = c?.full_name ?? name;
  }
  const item = [t.brand, t.model, t.size ? `size ${t.size}` : null].filter(Boolean).join(" ") || t.item_text || "pair";
  const emailed = to
    ? await sendTradeOffer({
        to,
        name,
        item: item.slice(0, 120),
        cash: cash && cash > 0 ? cash : null,
        credit: credit && credit > 0 ? credit : null,
        note: note || null,
        url: link,
        expiresAt,
      })
    : false;

  refresh();
  return { ok: true, link, emailed };
}

const completeSchema = z.object({
  id: uuid,
  /** Only for an offer answered in person at the counter. */
  choice: z.enum(["cash", "credit"]).optional(),
});

/** Pair received: post the credit / record the cash payout. */
export async function completeTradeInAction(input: unknown): Promise<TradeInActionResult> {
  const parsed = completeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const by = await staffId();
  const { data, error } = await createSupabaseAdminClient().rpc("complete_trade_in", {
    p_trade_in_id: parsed.data.id,
    p_staff_id: by,
    p_choice: parsed.data.choice ?? null,
  });
  if (error) return { ok: false, message: "Couldn't complete it." };
  if (data !== "completed") {
    return {
      ok: false,
      message:
        data === "invalid"
          ? "Pick cash or credit (and make sure that amount is set)."
          : `This trade-in is ${String(data).replace(/_/g, " ")}.`,
    };
  }
  refresh();
  return { ok: true };
}

/** Link the unit made from this trade-in (after adding it to inventory). */
export async function linkTradeInUnitAction(input: unknown): Promise<TradeInActionResult> {
  const parsed = z.object({ id: uuid, unitId: uuid }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  await staffId();
  const { error } = await createSupabaseAdminClient()
    .from("trade_ins")
    .update({ unit_id: parsed.data.unitId })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: "Couldn't link it." };
  refresh();
  return { ok: true };
}

export async function cancelTradeInAction(id: string): Promise<TradeInActionResult> {
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid request." };
  await staffId();
  const { data, error } = await createSupabaseAdminClient().rpc("cancel_trade_in", { p_trade_in_id: id });
  if (error || data !== "canceled") return { ok: false, message: "Couldn't cancel it." };
  refresh();
  return { ok: true };
}
