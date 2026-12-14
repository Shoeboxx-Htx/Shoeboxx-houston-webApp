"use server";

import { z } from "zod";
import { requireStaffPermission, refreshCaches, canSeeFinancials } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_inventory");
import { CONDITION_GRADES } from "@/lib/constants";
import { matchHuntListForUnit } from "@/lib/hunt/matching";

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
