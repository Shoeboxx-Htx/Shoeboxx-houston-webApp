"use server";

import { z } from "zod";
import { requireStaffPermission, refreshCaches, canSeeFinancials } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_inventory");
import { CONDITION_GRADES } from "@/lib/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/customers/phone";
import { logCustomerEvent } from "@/lib/customers/events";
import { closeHuntsForPurchase, matchHuntListForUnit } from "@/lib/hunt/matching";

export interface AdminResult {
  ok: boolean;
  message?: string;
}

const unitSchema = z
  .object({
    size: z.string().trim().min(1),
    condition_grade: z.enum(CONDITION_GRADES),
    asking_price: z.coerce.number().positive(),
    cost_basis: z.coerce.number().nonnegative().optional(),
    condition_notes: z.string().trim().max(2000).optional(),
    unit_photos: z.array(z.string()).default([]),
    acquired_at: z.string().optional(),
  })
  .refine(
    (u) => u.condition_grade === "DS" || !!u.condition_notes?.trim(),
    { message: "Used items need condition notes", path: ["condition_notes"] },
  );

export async function addUnit(
  productId: string,
  input: unknown,
): Promise<AdminResult> {
  const pid = z.string().uuid().safeParse(productId);
  const parsed = unitSchema.safeParse(input);
  if (!pid.success || !parsed.success) {
    return { ok: false, message: parsed.success ? "Invalid product." : parsed.error.issues[0]?.message };
  }
  const supabase = await requireAdmin();
  const { data: inserted, error } = await supabase.from("units").insert({
    product_id: pid.data,
    size: parsed.data.size,
    condition_grade: parsed.data.condition_grade,
    asking_price: parsed.data.asking_price,
    // Staff without view_financials can't set private cost.
    cost_basis: (await canSeeFinancials()) ? (parsed.data.cost_basis ?? null) : null,
    condition_notes: parsed.data.condition_notes ?? null,
    unit_photos: parsed.data.unit_photos,
    acquired_at: parsed.data.acquired_at || new Date().toISOString().slice(0, 10),
  }).select("id").maybeSingle();
  if (error || !inserted) return { ok: false, message: error?.message ?? "Could not add the unit." };

  // New stock -> Hunt List matches get a private early-access window first.
  const { matched, emailed, earlyAccessUntil } = await matchHuntListForUnit(inserted.id);
  refreshCaches();
  return {
    ok: true,
    message:
      matched > 0
        ? `Unit added · ${matched} Hunt List match${matched > 1 ? "es" : ""}${emailed > 0 ? `, ${emailed} emailed` : ""}${
            earlyAccessUntil ? " · members-only for 30 min, then public" : ""
          }`
        : undefined,
  };
}

const unitPatchSchema = z.object({
  size: z.string().trim().min(1).optional(),
  condition_grade: z.enum(CONDITION_GRADES).optional(),
  asking_price: z.coerce.number().positive().optional(),
  cost_basis: z.coerce.number().nonnegative().nullable().optional(),
  condition_notes: z.string().trim().max(2000).nullable().optional(),
  unit_photos: z.array(z.string()).optional(),
});

export async function updateUnit(
  unitId: string,
  patch: unknown,
): Promise<AdminResult> {
  const uid = z.string().uuid().safeParse(unitId);
  const parsed = unitPatchSchema.safeParse(patch);
  if (!uid.success || !parsed.success) {
    return { ok: false, message: "Invalid unit data." };
  }
  const supabase = await requireAdmin();
  // Staff without view_financials never see cost, so never let their edit
  // overwrite (or clear) it.
  const changes = { ...parsed.data };
  if (!(await canSeeFinancials())) delete changes.cost_basis;
  const { error } = await supabase
    .from("units")
    .update(changes)
    .eq("id", uid.data);
  if (error) return { ok: false, message: error.message };
  refreshCaches();
  return { ok: true };
}

/** Soft-remove a unit (status 'removed'): hidden everywhere, history kept. */
export async function removeUnit(unitId: string): Promise<AdminResult> {
  const uid = z.string().uuid().safeParse(unitId);
  if (!uid.success) return { ok: false, message: "Invalid unit." };
  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("units")
    .update({ status: "removed", reserved_until: null })
    .eq("id", uid.data)
    .in("status", ["available", "reserved"]);
  if (error) return { ok: false, message: error.message };
  refreshCaches();
  return { ok: true };
}

/** Mark a unit sold in-store. Omitted price -> asking price, flagged estimated. */
export async function markUnitSoldInStore(
  unitId: string,
  price?: number | null,
  buyer?: string | null,
): Promise<AdminResult> {
  const parsed = z
    .object({
      unitId: z.string().uuid(),
      price: z.coerce.number().positive().nullable().optional(),
      buyer: z.string().trim().max(120).nullable().optional(),
    })
    .safeParse({ unitId, price, buyer });
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  // Optional buyer at the register: a phone number or an email.
  const contact = parsed.data.buyer?.trim() || "";
  const buyerEmail = contact.includes("@") ? contact.toLowerCase() : null;
  const buyerPhone = !buyerEmail && contact ? normalizePhone(contact) : null;
  if (contact && !buyerEmail && !buyerPhone) {
    return { ok: false, message: "Buyer: enter a valid phone number or email (or leave it blank)." };
  }

  const supabase = await requireStaffPermission("mark_sold");
  const { data, error } = await supabase.rpc("mark_unit_sold_instore", {
    p_unit_id: parsed.data.unitId,
    p_sold_price: parsed.data.price ?? undefined,
  });
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Unit could not be marked sold." };

  let linked = false;
  if (buyerEmail || buyerPhone) {
    linked = await attachInStoreBuyer(parsed.data.unitId, buyerEmail, buyerPhone);
  }
  refreshCaches();
  return { ok: true, message: linked ? "Saved to the buyer's profile." : undefined };
}

/** Put an in-store sale on the buyer's profile (privileged write). */
async function attachInStoreBuyer(unitId: string, email: string | null, phone: string | null): Promise<boolean> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: customerId } = await admin.rpc("upsert_customer", {
      p_email: email,
      p_phone: phone,
      p_source: "in_store",
    });
    if (!customerId) return false;
    await admin.from("units").update({ buyer_id: customerId }).eq("id", unitId);
    const { data: unit } = await admin.from("units").select("product_id, size").eq("id", unitId).maybeSingle();
    const { data: product } = unit
      ? await admin.from("products").select("brand").eq("id", unit.product_id).maybeSingle()
      : { data: null };
    await logCustomerEvent({
      type: "purchase",
      customerId,
      productId: unit?.product_id ?? null,
      unitId,
      size: unit?.size ?? null,
      brand: product?.brand ?? null,
      props: { channel: "in_store" },
    });
    await closeHuntsForPurchase(customerId, unit?.product_id ?? null, unit?.size ?? null);
    return true;
  } catch (err) {
    console.error("[admin] attach in-store buyer failed:", err);
    return false;
  }
}
