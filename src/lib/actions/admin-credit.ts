"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface CreditActionResult {
  ok: boolean;
  message?: string;
}

const entrySchema = z.object({
  customerId: z.string().uuid(),
  /** Dollars, always positive here; `kind` decides the direction. */
  amount: z.coerce.number().positive("Enter an amount.").max(100_000),
  kind: z.enum(["promo", "add", "remove", "spend_in_store"]),
  note: z.string().trim().max(300).optional(),
});

/**
 * Staff credit movements, posted immediately:
 *   promo           +  goodwill / promo credit
 *   add / remove    +/- correction (needs a note)
 *   spend_in_store  -  customer pays (part of) an in-store sale with credit
 * Spends can't take the balance below zero (enforced in staff_credit_entry).
 */
export async function staffCreditAction(input: unknown): Promise<CreditActionResult> {
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const { customerId, amount, kind, note } = parsed.data;
  if ((kind === "add" || kind === "remove") && !note) {
    return { ok: false, message: "Add a note saying why." };
  }

  const supabase = await requireStaffPermission("manage_credit");
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const cents = Math.round(amount * 100);
  const signed = kind === "remove" || kind === "spend_in_store" ? -cents : cents;
  const reason = kind === "promo" ? "promo" : kind === "spend_in_store" ? "redemption" : "adjustment";
  const defaultNote = kind === "spend_in_store" ? "Spent in store" : null;

  const { error } = await createSupabaseAdminClient().rpc("staff_credit_entry", {
    p_customer_id: customerId,
    p_amount_cents: signed,
    p_reason: reason,
    p_note: note || defaultNote,
    p_staff_id: user?.id ?? null,
  });
  if (error) {
    return {
      ok: false,
      message: error.message.includes("Not enough") ? "Not enough store credit." : "Couldn't save. Try again.",
    };
  }
  revalidatePath(`/admin/customers/${customerId}`);
  revalidatePath("/admin/credit");
  return { ok: true };
}
