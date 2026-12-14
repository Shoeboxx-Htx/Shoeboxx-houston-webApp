"use server";

import { z } from "zod";
import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { requireStaffPermission, refreshCaches, canSeeFinancials } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_inventory");
import {
  PRODUCT_STATUSES,
  CATEGORIES,
  CONDITION_GRADES,
} from "@/lib/constants";
import { slugify } from "@/lib/utils";

export interface AdminResult {
  ok: boolean;
  message?: string;
}

export async function setProductStatus(
  id: string,
  status: string,
): Promise<AdminResult> {
  const parsed = z
    .object({ id: z.string().uuid(), status: z.enum(PRODUCT_STATUSES) })
    .safeParse({ id, status });
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("products")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };

  refreshCaches();
  return { ok: true };
}

export async function setProductFeatured(
  id: string,
  featured: boolean,
): Promise<AdminResult> {
  const parsed = z
    .object({ id: z.string().uuid(), featured: z.boolean() })
    .safeParse({ id, featured });
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("products")
    .update({ featured: parsed.data.featured })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };

  refreshCaches();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Create product (+ its units) in one shot
// ---------------------------------------------------------------------------
// Must stay non-exported: a "use server" file may only export async functions.
const unitInputSchema = z
  .object({
    size: z.string().trim().min(1, "Size is required"),
    condition_grade: z.enum(CONDITION_GRADES),
    asking_price: z.coerce.number().positive("Price must be > 0"),
    cost_basis: z.coerce.number().nonnegative().optional(),
    condition_notes: z.string().trim().max(2000).optional(),
    unit_photos: z.array(z.string()).default([]),
    acquired_at: z.string().optional(),
  })
  .refine(
    (u) =>
      u.condition_grade === "DS" ||
      (!!u.condition_notes && u.condition_notes.length > 0),
    { message: "Used items need condition notes", path: ["condition_notes"] },
  );

const productInputSchema = z.object({
  brand: z.string().trim().min(1, "Brand is required"),
  model: z.string().trim().min(1, "Model is required"),
  colorway: z.string().trim().optional(),
  category: z.enum(CATEGORIES),
  style_code: z.string().trim().optional(),
  retail_price: z.coerce.number().positive().optional(),
  description: z.string().trim().max(4000).optional(),
  tags: z.array(z.string()).default([]),
  hero_images: z.array(z.string()).default([]),
  status: z.enum(PRODUCT_STATUSES).default("draft"),
  featured: z.boolean().default(false),
  units: z.array(unitInputSchema).min(1, "Add at least one unit"),
});

export type ProductInput = z.input<typeof productInputSchema>;

export interface CreateProductResult {
  ok: boolean;
  productId?: string;
  message?: string;
}

async function uniqueSlug(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  base: string,
): Promise<string> {
  const { data } = await supabase
    .from("products")
    .select("slug")
    .like("slug", `${base}%`);
  const taken = new Set((data ?? []).map((r) => r.slug));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 50; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

export async function createProduct(
  input: ProductInput,
): Promise<CreateProductResult> {
  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid product." };
  }
  const p = parsed.data;

  const supabase = await requireAdmin();
  const base = slugify(`${p.brand} ${p.model} ${p.colorway ?? ""}`);
  const slug = await uniqueSlug(supabase, base || slugify(`${p.brand}-${Date.now()}`));

  const { data: product, error } = await supabase
    .from("products")
    .insert({
      brand: p.brand,
      model: p.model,
      colorway: p.colorway ?? null,
      category: p.category,
      style_code: p.style_code ?? null,
      retail_price: p.retail_price ?? null,
      description: p.description ?? null,
      tags: p.tags,
      hero_images: p.hero_images,
      slug,
      status: p.status,
      featured: p.featured,
    })
    .select("id")
    .single();

  if (error || !product) {
    return { ok: false, message: error?.message ?? "Could not create product." };
  }

  const seeCost = await canSeeFinancials();
  const { error: unitErr } = await supabase.from("units").insert(
    p.units.map((u) => ({
      product_id: product.id,
      size: u.size,
      condition_grade: u.condition_grade,
      asking_price: u.asking_price,
      cost_basis: seeCost ? (u.cost_basis ?? null) : null,
      condition_notes: u.condition_notes ?? null,
      unit_photos: u.unit_photos,
      // acquired_at is NOT NULL with a default; pass today when unspecified
      // (supabase-js serializes an undefined value as null, which violates it).
      acquired_at: u.acquired_at || new Date().toISOString().slice(0, 10),
    })),
  );

  if (unitErr) {
    // Roll back the product so we don't leave one with no units.
    await supabase.from("products").delete().eq("id", product.id);
    return { ok: false, message: `Units: ${unitErr.message}` };
  }

  refreshCaches();
  return { ok: true, productId: product.id };
}

const productPatchSchema = z.object({
  brand: z.string().trim().min(1),
  model: z.string().trim().min(1),
  colorway: z.string().trim().nullable().optional(),
  category: z.enum(CATEGORIES),
  style_code: z.string().trim().nullable().optional(),
  retail_price: z.coerce.number().positive().nullable().optional(),
  comeback_price_new: z.coerce.number().positive().nullable().optional(),
  comeback_price_used: z.coerce.number().positive().nullable().optional(),
  description: z.string().trim().max(4000).nullable().optional(),
  tags: z.array(z.string()).optional(),
  hero_images: z.array(z.string()).optional(),
});

export async function updateProduct(
  id: string,
  patch: unknown,
): Promise<AdminResult> {
  const parsedId = z.string().uuid().safeParse(id);
  const parsed = productPatchSchema.safeParse(patch);
  if (!parsedId.success || !parsed.success) {
    return { ok: false, message: "Invalid product data." };
  }
  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("products")
    .update({
      ...parsed.data,
      colorway: parsed.data.colorway ?? null,
      style_code: parsed.data.style_code ?? null,
      retail_price: parsed.data.retail_price ?? null,
      comeback_price_new: parsed.data.comeback_price_new ?? null,
      comeback_price_used: parsed.data.comeback_price_used ?? null,
      description: parsed.data.description ?? null,
    })
    .eq("id", parsedId.data);
  if (error) return { ok: false, message: error.message };
  refreshCaches();
  return { ok: true };
}
