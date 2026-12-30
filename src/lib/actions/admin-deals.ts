"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { STORE_FEATURES_TAG } from "@/lib/store-features";
import { requireStaffPermission } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_deals");

type Result = { ok: boolean; message?: string };

const dealSchema = z.object({
  title: z.string().trim().min(1, "Title is required"),
  brand: z.string().trim().optional(),
  size: z.string().trim().optional(),
  price: z.coerce.number().positive("Price must be > 0"),
  originalPrice: z.coerce.number().positive().optional(),
  imagePath: z.string().optional(),
  note: z.string().trim().max(500).optional(),
});

function refresh() {
  revalidatePath("/deals");
  updateTag(STORE_FEATURES_TAG);
  revalidatePath("/admin/deals");
}

export async function createDeal(input: unknown): Promise<Result> {
  const parsed = dealSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const d = parsed.data;
  const supabase = await requireAdmin();
  const { error } = await supabase.from("deals").insert({
    title: d.title,
    brand: d.brand ?? null,
    size: d.size ?? null,
    price: d.price,
    original_price: d.originalPrice ?? null,
    image_url: d.imagePath ?? null,
    note: d.note ?? null,
  });
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}

export async function setDealSold(id: string, sold: boolean): Promise<Result> {
  const parsed = z.object({ id: z.string().uuid(), sold: z.boolean() }).safeParse({ id, sold });
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("deals").update({ sold: parsed.data.sold }).eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}

export async function setDealActive(id: string, active: boolean): Promise<Result> {
  const parsed = z.object({ id: z.string().uuid(), active: z.boolean() }).safeParse({ id, active });
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("deals").update({ active: parsed.data.active }).eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}

export async function deleteDeal(id: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Invalid id." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("deals").delete().eq("id", parsed.data);
  if (error) return { ok: false, message: error.message };
  refresh();
  return { ok: true };
}
