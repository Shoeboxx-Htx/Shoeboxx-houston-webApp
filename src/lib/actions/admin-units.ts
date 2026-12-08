"use server";

import { z } from "zod";
import { requireStaffPermission, refreshCaches, canSeeFinancials } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_inventory");
import { notifyWaitlistForNewUnit } from "@/lib/waitlist-notify";
import { CONDITION_GRADES } from "@/lib/constants";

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
  const { error } = await supabase.from("units").insert({
    product_id: pid.data,
    size: parsed.data.size,
    condition_grade: parsed.data.condition_grade,
    asking_price: parsed.data.asking_price,
    // Staff without view_financials can't set private cost.
    cost_basis: (await canSeeFinancials()) ? (parsed.data.cost_basis ?? null) : null,
    condition_notes: parsed.data.condition_notes ?? null,
    unit_photos: parsed.data.unit_photos,
    acquired_at: parsed.data.acquired_at || new Date().toISOString().slice(0, 10),
  });
  if (error) return { ok: false, message: error.message };

  // New available stock -> alert matching waitlist entries (best-effort).
  const { matched, sent } = await notifyWaitlistForNewUnit(
    supabase,
    pid.data,
    parsed.data.size,
  );
  refreshCaches();
  return {
    ok: true,
    message:
      matched > 0
        ? `Unit added · ${matched} waitlist match${matched > 1 ? "es" : ""}${sent > 0 ? `, ${sent} alerted` : ""}`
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
): Promise<AdminResult> {
  const parsed = z
    .object({
      unitId: z.string().uuid(),
      price: z.coerce.number().positive().nullable().optional(),
    })
    .safeParse({ unitId, price });
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  const supabase = await requireStaffPermission("mark_sold");
  const { data, error } = await supabase.rpc("mark_unit_sold_instore", {
    p_unit_id: parsed.data.unitId,
    p_sold_price: parsed.data.price ?? undefined,
  });
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Unit could not be marked sold." };
  refreshCaches();
  return { ok: true };
}
