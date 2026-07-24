import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ProductStatus, UnitStatus } from "@/lib/constants";

/** A unit row as the admin sees it (includes private fields). */
export interface AdminUnit {
  id: string;
  size: string;
  condition_grade: string;
  condition_notes: string | null;
  unit_photos: string[];
  asking_price: number;
  cost_basis: number | null;
  acquired_at: string;
  status: UnitStatus;
  reserved_until: string | null;
  sale_channel: string | null;
  sold_price: number | null;
  sold_price_estimated: boolean;
  sold_at: string | null;
}

export interface AdminProductSummary {
  id: string;
  brand: string;
  model: string;
  colorway: string | null;
  category: string;
  slug: string;
  status: ProductStatus;
  featured: boolean;
  hero_images: string[];
  created_at: string;
  counts: { available: number; reserved: number; sold: number; total: number };
  fromPrice: number | null;
}

/** Full admin catalog — every product, with unit-status counts. */
export async function getAdminCatalog(): Promise<AdminProductSummary[]> {
  const supabase = await createSupabaseServerClient();

  const [{ data: products, error: pErr }, { data: units, error: uErr }] =
    await Promise.all([
      supabase
        .from("products")
        .select(
          "id, brand, model, colorway, category, slug, status, featured, hero_images, created_at",
        )
        .order("created_at", { ascending: false }),
      supabase.from("units").select("product_id, status, asking_price"),
    ]);

  if (pErr) throw new Error(`admin products: ${pErr.message}`);
  if (uErr) throw new Error(`admin units: ${uErr.message}`);

  const byProduct = new Map<string, { status: UnitStatus; asking_price: number }[]>();
  for (const u of units ?? []) {
    const list = byProduct.get(u.product_id) ?? [];
    list.push({ status: u.status, asking_price: u.asking_price });
    byProduct.set(u.product_id, list);
  }

  return (products ?? []).map((p) => {
    const us = byProduct.get(p.id) ?? [];
    const available = us.filter((u) => u.status === "available");
    return {
      ...p,
      counts: {
        available: available.length,
        reserved: us.filter((u) => u.status === "reserved").length,
        sold: us.filter((u) => u.status === "sold").length,
        total: us.length,
      },
      fromPrice: available.length
        ? Math.min(...available.map((u) => u.asking_price))
        : null,
    };
  });
}

/** A single product with all its units, for the product manager. */
export async function getAdminProduct(id: string) {
  const supabase = await createSupabaseServerClient();
  const { data: product, error } = await supabase
    .from("products")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error(`admin product: ${error.message}`);
  if (!product) return null;

  const { data: units, error: uErr } = await supabase
    .from("units")
    .select("*")
    .eq("product_id", id)
    .order("created_at", { ascending: true });
  if (uErr) throw new Error(`admin product units: ${uErr.message}`);

  return { product, units: (units ?? []) as AdminUnit[] };
}

export interface AdminOrder {
  id: string;
  created_at: string;
  customer_email: string | null;
  amount: number | null;
  currency: string;
  payment_status: string | null;
  stripe_session_id: string | null;
  shipping: unknown;
  item: { brand: string; model: string; colorway: string | null; size: string; slug: string } | null;
}

/** Online orders, newest first, with the purchased item joined in. */
export async function getAdminOrders(): Promise<AdminOrder[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id, created_at, customer_email, amount, currency, payment_status, stripe_session_id, shipping, units(size, products(brand, model, colorway, slug))",
    )
    .order("created_at", { ascending: false });
  if (error) throw new Error(`admin orders: ${error.message}`);

  return (data ?? []).map((o) => {
    const unit = (o as { units?: unknown }).units as
      | { size: string; products?: { brand: string; model: string; colorway: string | null; slug: string } }
      | null;
    const p = unit?.products;
    return {
      id: o.id,
      created_at: o.created_at,
      customer_email: o.customer_email,
      amount: o.amount,
      currency: o.currency,
      payment_status: o.payment_status,
      stripe_session_id: o.stripe_session_id,
      shipping: o.shipping,
      item: p
        ? { brand: p.brand, model: p.model, colorway: p.colorway, size: unit!.size, slug: p.slug }
        : null,
    };
  });
}

/** Distinct brands + models for autocomplete in the add-product flow. */
export async function getBrandModelSuggestions(): Promise<{
  brands: string[];
  models: string[];
}> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from("products").select("brand, model");
  const brands = new Set<string>();
  const models = new Set<string>();
  for (const r of data ?? []) {
    if (r.brand) brands.add(r.brand);
    if (r.model) models.add(r.model);
  }
  return {
    brands: [...brands].sort(),
    models: [...models].sort(),
  };
}
