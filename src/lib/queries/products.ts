import { unstable_cache } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { ProductPublicRow, UnitPublicRow } from "@/lib/types/database";
import {
  type ProductWithUnits,
  isSoldOut,
  availableGrades,
} from "@/lib/domain/product";
import type { ShopFacets, ShopFilters, SortKey } from "@/lib/shop-params";
import { shopFacets, matches, sortProducts, matchesQuery } from "@/lib/shop-filter";

export type { ShopFacets, ShopFilters, SortKey };

export const CATALOG_TAG = "catalog";

/**
 * The full public catalog: every live product with its available units,
 * sold-out products removed. Inventory here is a boutique's — a fast-cycling
 * set (tens to low hundreds of items) — so we fetch the live set once
 * and filter/sort in the RSC. Cached under CATALOG_TAG; admin mutations call
 * revalidateTag(CATALOG_TAG).
 */
export const getCatalog = unstable_cache(
  async (): Promise<ProductWithUnits[]> => {
    const supabase = createSupabasePublicClient();

    const [{ data: products, error: pErr }, { data: units, error: uErr }] =
      await Promise.all([
        supabase
          .from("products_public")
          .select("*")
          .eq("status", "live"),
        supabase
          .from("units_public")
          .select("*")
          .eq("status", "available"),
      ]);

    if (pErr) throw new Error(`catalog products: ${pErr.message}`);
    if (uErr) throw new Error(`catalog units: ${uErr.message}`);

    const unitsByProduct = new Map<string, UnitPublicRow[]>();
    for (const u of units ?? []) {
      const list = unitsByProduct.get(u.product_id) ?? [];
      list.push(u);
      unitsByProduct.set(u.product_id, list);
    }

    return (products ?? [])
      .map((p: ProductPublicRow) => ({ ...p, units: unitsByProduct.get(p.id) ?? [] }))
      .filter((p) => !isSoldOut(p));
  },
  ["catalog"],
  { tags: [CATALOG_TAG], revalidate: 120 },
);

/** Newest live products first ("Fresh In"). */
export async function getFreshIn(limit = 8): Promise<ProductWithUnits[]> {
  const catalog = await getCatalog();
  return [...catalog]
    .sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at))
    .slice(0, limit);
}

/** Admin-featured products ("Heat"). */
export async function getFeatured(limit = 8): Promise<ProductWithUnits[]> {
  const catalog = await getCatalog();
  return catalog.filter((p) => p.featured).slice(0, limit);
}

export async function getRelated(
  product: ProductWithUnits,
  limit = 4,
): Promise<ProductWithUnits[]> {
  const catalog = await getCatalog();
  const sameBrand = catalog.filter(
    (p) => p.id !== product.id && p.brand === product.brand,
  );
  const sameCategory = catalog.filter(
    (p) =>
      p.id !== product.id &&
      p.brand !== product.brand &&
      p.category === product.category,
  );
  return [...sameBrand, ...sameCategory].slice(0, limit);
}

/**
 * A single product by slug WITH all non-removed units (available + sold), so
 * the caller can render the size selector and detect the sold-out state for the
 * Sold page. Returns null if the product isn't publicly visible at all.
 */
export const getProductBySlug = unstable_cache(
  async (slug: string): Promise<ProductWithUnits | null> => {
    const supabase = createSupabasePublicClient();

    const { data: product, error } = await supabase
      .from("products_public")
      .select("*")
      .eq("slug", slug)
      .maybeSingle();

    if (error) throw new Error(`product ${slug}: ${error.message}`);
    if (!product) return null;

    const { data: units, error: uErr } = await supabase
      .from("units_public")
      .select("*")
      .eq("product_id", product.id);

    if (uErr) throw new Error(`product units ${slug}: ${uErr.message}`);
    return { ...product, units: units ?? [] };
  },
  ["product-by-slug"],
  { tags: [CATALOG_TAG], revalidate: 120 },
);

/** All live product slugs — for generateStaticParams / sitemap. */
export async function getAllLiveSlugs(): Promise<string[]> {
  const supabase = createSupabasePublicClient();
  const { data } = await supabase
    .from("products_public")
    .select("slug")
    .eq("status", "live");
  return (data ?? []).map((r) => r.slug);
}

// ---------------------------------------------------------------------------
// Shop filtering / sorting (applied in the RSC over the cached catalog)
// ---------------------------------------------------------------------------
export interface ShopResult {
  products: ProductWithUnits[];
  /** The order actually applied. */
  sort: SortKey;
  /** Facets for building filter controls, derived from the current category. */
  facets: ShopFacets;
}

export async function getShop(filters: ShopFilters): Promise<ShopResult> {
  const catalog = await getCatalog();

  const scope = filters.category
    ? catalog.filter((p) => p.category === filters.category)
    : catalog;

  const facets = shopFacets(scope, filters);
  const sort: SortKey = filters.sort ?? "newest";
  const products = sortProducts(scope.filter((p) => matches(p, filters)), sort);

  return { products, sort, facets };
}

export { matchesQuery };

// re-export for callers building badge rows
export { availableGrades };
