"use server";

import { z } from "zod";
import { requireStaffPermission, refreshCaches, canSeeFinancials } from "@/lib/admin-guard";

const requireAdmin = () => requireStaffPermission("manage_inventory");
import { CONDITION_GRADES, isUsedGrade } from "@/lib/constants";
import { slugify } from "@/lib/utils";

const rowSchema = z.object({
  name: z.string().trim().min(1),
  brand: z.string().trim().min(1),
  size: z.string().trim().min(1),
  condition: z.enum(CONDITION_GRADES),
  price: z.coerce.number().positive(),
  cost: z.coerce.number().nonnegative().optional(),
});

export type ImportRow = z.input<typeof rowSchema>;

export interface ImportResult {
  ok: boolean;
  message?: string;
  created?: { products: number; units: number };
}

/**
 * Bulk-create products + units from pasted rows (name, brand, size, condition,
 * price, cost). Rows are grouped into products by brand+name. Everything lands
 * as a draft; photos and real condition notes get added from the catalog after.
 */
export async function bulkImportAction(rows: unknown): Promise<ImportResult> {
  const parsed = z.array(rowSchema).min(1).safeParse(rows);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, message: `Row problem: ${issue?.path.join(".")} ${issue?.message}` };
  }
  const supabase = await requireAdmin();

  // Existing slugs, so batch-generated ones stay unique.
  const { data: existing } = await supabase.from("products").select("slug");
  const taken = new Set((existing ?? []).map((r) => r.slug));
  const freeSlug = (base: string) => {
    let s = base || `product-${Date.now().toString(36)}`;
    let i = 2;
    while (taken.has(s)) s = `${base}-${i++}`;
    taken.add(s);
    return s;
  };

  // Group rows into products by brand+name.
  const groups = new Map<string, { brand: string; name: string; rows: typeof parsed.data }>();
  for (const r of parsed.data) {
    const key = `${r.brand.toLowerCase()}|${r.name.toLowerCase()}`;
    const g = groups.get(key) ?? { brand: r.brand, name: r.name, rows: [] };
    g.rows.push(r);
    groups.set(key, g);
  }

  const seeCost = await canSeeFinancials();
  let productCount = 0;
  let unitCount = 0;

  for (const g of groups.values()) {
    const slug = freeSlug(slugify(`${g.brand} ${g.name}`));
    const { data: product, error } = await supabase
      .from("products")
      .insert({ brand: g.brand, model: g.name, category: "sneakers", status: "draft", slug })
      .select("id")
      .single();
    if (error || !product) {
      return { ok: false, message: `Failed on ${g.brand} ${g.name}: ${error?.message}` };
    }
    productCount++;

    const { error: unitErr } = await supabase.from("units").insert(
      g.rows.map((r) => ({
        product_id: product.id,
        size: r.size,
        condition_grade: r.condition,
        asking_price: r.price,
        cost_basis: seeCost ? (r.cost ?? null) : null,
        condition_notes: isUsedGrade(r.condition)
          ? "Condition details and photos to be added."
          : null,
      })),
    );
    if (unitErr) {
      await supabase.from("products").delete().eq("id", product.id);
      return { ok: false, message: `Units failed for ${g.brand} ${g.name}: ${unitErr.message}` };
    }
    unitCount += g.rows.length;
  }

  refreshCaches();
  return { ok: true, created: { products: productCount, units: unitCount } };
}
