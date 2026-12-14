"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission, refreshCaches } from "@/lib/admin-guard";
import { getShopSettings } from "@/lib/shop-settings";
import { getRegisterDay } from "@/lib/daily-check";
import type { Json } from "@/lib/types/database";

type Result = { ok: boolean; message?: string };

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Link a tap sale to the Stripe charge it was paid with. */
export async function linkTapSale(saleId: string, paymentIntent: string): Promise<Result> {
  const parsed = z
    .object({ saleId: z.string().uuid(), paymentIntent: z.string().regex(/^pi_[A-Za-z0-9_]+$/) })
    .safeParse({ saleId, paymentIntent });
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireStaffPermission("mark_sold");
  const { data, error } = await supabase
    .from("in_store_sales")
    .update({ stripe_payment_intent: parsed.data.paymentIntent })
    .eq("id", parsed.data.saleId)
    .eq("method", "tap")
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Only tap sales can be linked to a charge." };
  revalidatePath("/admin/daily-check");
  return { ok: true, message: "Linked." };
}

/** Void a tap/cash sale logged by mistake: the pair goes back on sale. */
export async function voidSale(saleId: string, reason: string): Promise<Result> {
  const parsed = z
    .object({ saleId: z.string().uuid(), reason: z.string().trim().min(3, "Say why.").max(300) })
    .safeParse({ saleId, reason });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  const supabase = await requireStaffPermission("mark_sold");
  const { data, error } = await supabase.rpc("void_in_store_sale", {
    p_sale_id: parsed.data.saleId,
    p_reason: parsed.data.reason,
  });
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Couldn't void it (already voided, or a QR checkout — refund those in Stripe)." };
  refreshCaches();
  revalidatePath("/admin/daily-check");
  return { ok: true, message: "Voided. The pair is back on sale." };
}

const closeSchema = z.object({
  date: dateSchema,
  openingFloat: z.coerce.number().min(0).max(100000),
  countedCash: z.coerce.number().min(0).max(100000).nullable(),
  notes: z.string().trim().max(2000).optional(),
});

/** Save the day's close-out (numbers recomputed on the server). */
export async function saveCloseout(input: z.input<typeof closeSchema>): Promise<Result> {
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  const supabase = await requireStaffPermission("mark_sold");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const shop = await getShopSettings();
  const day = await getRegisterDay(parsed.data.date, shop.timezone);

  const expected = Math.round((parsed.data.openingFloat + day.totals.cash) * 100) / 100;
  const unmatched = {
    charges: (day.charges ?? [])
      .filter((c) => c.match === "unmatched")
      .map((c) => ({ id: c.id, amount: c.amount, last4: c.last4, created: c.created })),
    tapSalesWithoutCharge: day.sales
      .filter((s) => !s.voided && s.method === "tap" && !(day.charges ?? []).some((c) => c.saleId === s.id))
      .map((s) => ({ id: s.id, total: s.total, item: s.item })),
  };

  const { error } = await supabase.from("register_closeouts").upsert(
    {
      business_date: parsed.data.date,
      opening_float: parsed.data.openingFloat,
      cash_sales: day.totals.cash,
      expected_cash: expected,
      counted_cash: parsed.data.countedCash,
      card_sales: Math.round((day.totals.tap + day.totals.qr) * 100) / 100,
      stripe_charges_total: day.charges
        ? Math.round(day.charges.reduce((a, c) => a + c.amount - c.refunded, 0) * 100) / 100
        : null,
      unmatched: unmatched as unknown as Json,
      notes: parsed.data.notes || null,
      closed_by: user?.id ?? null,
      closed_at: new Date().toISOString(),
    },
    { onConflict: "business_date" },
  );
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/daily-check");
  const variance = parsed.data.countedCash == null ? null : parsed.data.countedCash - expected;
  return {
    ok: true,
    message:
      variance == null
        ? "Saved."
        : Math.abs(variance) < 0.005
          ? "Saved — cash drawer balances."
          : `Saved — drawer is ${variance > 0 ? "over" : "short"} by $${Math.abs(variance).toFixed(2)}.`,
  };
}
