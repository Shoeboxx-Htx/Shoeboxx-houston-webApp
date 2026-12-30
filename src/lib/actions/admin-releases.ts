"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { STORE_FEATURES_TAG } from "@/lib/store-features";
import { requireStaffPermission, refreshCaches } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_preorders");
import { slugify } from "@/lib/utils";

type Result = { ok: boolean; message?: string; releaseId?: string };

const releaseSchema = z.object({
  brand: z.string().trim().min(1, "Brand is required"),
  model: z.string().trim().min(1, "Model is required"),
  colorway: z.string().trim().optional(),
  description: z.string().trim().max(2000).optional(),
  imagePath: z.string().optional(),
  price: z.coerce.number().positive("Price must be > 0"),
  sizes: z.array(z.string().trim().min(1)).min(1, "Add at least one size"),
  releaseDate: z.string().optional(),
  status: z.enum(["upcoming", "open", "closed"]).default("open"),
});

export async function createRelease(input: unknown): Promise<Result> {
  const parsed = releaseSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const r = parsed.data;
  const supabase = await requireAdmin();

  const base = slugify(`${r.brand} ${r.model} ${r.colorway ?? ""}`) || `drop-${Date.now().toString(36)}`;
  const { data: existing } = await supabase.from("releases").select("slug").like("slug", `${base}%`);
  const taken = new Set((existing ?? []).map((x) => x.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;

  const { data, error } = await supabase
    .from("releases")
    .insert({
      brand: r.brand,
      model: r.model,
      colorway: r.colorway ?? null,
      description: r.description ?? null,
      image_url: r.imagePath ?? null,
      price: r.price,
      sizes: r.sizes,
      release_date: r.releaseDate || null,
      status: r.status,
      slug,
    })
    .select("id")
    .single();
  if (error || !data) return { ok: false, message: error?.message ?? "Could not create drop." };

  revalidatePath("/drops");
  updateTag(STORE_FEATURES_TAG);
  revalidatePath("/admin/drops");
  return { ok: true, releaseId: data.id };
}

export async function setReleaseStatus(id: string, status: string): Promise<Result> {
  const parsed = z
    .object({ id: z.string().uuid(), status: z.enum(["upcoming", "open", "closed"]) })
    .safeParse({ id, status });
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("releases")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/drops");
  updateTag(STORE_FEATURES_TAG);
  revalidatePath("/admin/drops");
  return { ok: true };
}

export async function deleteRelease(id: string): Promise<Result> {
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Invalid id." };
  const supabase = await requireAdmin();
  const { error } = await supabase.from("releases").delete().eq("id", parsed.data);
  if (error) return { ok: false, message: error.message };
  refreshCaches();
  revalidatePath("/admin/drops");
  return { ok: true };
}
