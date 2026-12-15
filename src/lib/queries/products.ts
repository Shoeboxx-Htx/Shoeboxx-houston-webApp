import { unstable_cache } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { ProductPublicRow, UnitPublicRow } from "@/lib/types/database";
import {
  type ProductWithUnits,
  availableUnits,
  fromPrice,
  isSoldOut,
  availableSizes,
  availableGrades,
} from "@/lib/domain/product";
import type { Category } from "@/lib/constants";
import { canPersonalize, rankForYou, type ShopperTaste } from "@/lib/personalize/rank";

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
export type SortKey = "for-you" | "newest" | "price-asc" | "price-desc";

export interface ShopFilters {
  category?: Category;
  brands?: string[];
  sizes?: string[];
  /** "ds" = deadstock only, "used" = any used grade. */
  condition?: "ds" | "used";
  minPrice?: number;
  maxPrice?: number;
  sort?: SortKey;
  /** Free-text search over brand, model, colorway and style code. */
  q?: string;
}

export interface ShopResult {
  products: ProductWithUnits[];
  /** The order actually applied (an absent sort resolves to for-you or newest). */
  sort: SortKey;
  /** Facets for building filter controls, derived from the current category. */
  facets: {
    brands: string[];
    sizes: string[];
    priceRange: [number, number];
  };
}

export async function getShop(filters: ShopFilters, taste: ShopperTaste | null = null): Promise<ShopResult> {
  const catalog = await getCatalog();

  const scope = filters.category
    ? catalog.filter((p) => p.category === filters.category)
    : catalog;

  // Facets reflect the category scope (before the finer filters).
  const brands = [...new Set(scope.map((p) => p.brand))].sort();
  const sizeSet = new Set<string>();
  let lo = Infinity;
  let hi = 0;
  for (const p of scope) {
    for (const s of availableSizes(p)) sizeSet.add(s);
    for (const u of availableUnits(p)) {
      lo = Math.min(lo, u.asking_price);
      hi = Math.max(hi, u.asking_price);
    }
  }
  const priceRange: [number, number] = [
    Number.isFinite(lo) ? Math.floor(lo) : 0,
    hi ? Math.ceil(hi) : 0,
  ];

  let products = scope.filter((p) => matches(p, filters));

  const personal = canPersonalize(taste);
  let sort: SortKey = filters.sort ?? (personal ? "for-you" : "newest");
  if (sort === "for-you" && !personal) sort = "newest";
  products = sort === "for-you" && personal ? rankForYou(products, taste) : sortProducts(products, sort);

  return {
    products,
    sort,
    facets: { brands, sizes: sortSizes([...sizeSet]), priceRange },
  };
}

/** Every word of the query must appear in brand/model/colorway/style code. */
export function matchesQuery(p: ProductPublicRow, q: string): boolean {
  const hay = [p.brand, p.model, p.colorway, p.style_code, ...(p.tags ?? [])]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

function matches(p: ProductWithUnits, f: ShopFilters): boolean {
  if (f.q && !matchesQuery(p, f.q)) return false;
  if (f.brands?.length && !f.brands.includes(p.brand)) return false;

  // Unit-level filters must be satisfied by at least one available unit.
  const units = availableUnits(p);
  const ok = units.some((u) => {
    if (f.sizes?.length && !f.sizes.includes(u.size)) return false;
    if (f.condition === "ds" && u.condition_grade !== "DS") return false;
    if (f.condition === "used" && u.condition_grade === "DS") return false;
    if (f.minPrice != null && u.asking_price < f.minPrice) return false;
    if (f.maxPrice != null && u.asking_price > f.maxPrice) return false;
    return true;
  });
  return ok;
}

function sortProducts(list: ProductWithUnits[], sort: SortKey): ProductWithUnits[] {
  const copy = [...list];
  switch (sort) {
    case "price-asc":
      return copy.sort((a, b) => (fromPrice(a) ?? 0) - (fromPrice(b) ?? 0));
    case "price-desc":
      return copy.sort((a, b) => (fromPrice(b) ?? 0) - (fromPrice(a) ?? 0));
    case "newest":
    case "for-you":
    default:
      return copy.sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));
  }
}

const APPAREL_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "2XL", "XXXL", "3XL"];

/** Shoe sizes low→high, then clothing XS→XXL, then anything else A→Z. */
function sortSizes(sizes: string[]): string[] {
  const rank = (s: string): [number, number, string] => {
    const n = parseFloat(s.match(/(\d+(\.\d+)?)/)?.[1] ?? "");
    if (!Number.isNaN(n) && !/^\d?X+[SL]$/i.test(s.trim())) return [0, n, s];
    const a = APPAREL_ORDER.indexOf(s.trim().toUpperCase());
    if (a >= 0) return [1, a, s];
    return [2, 0, s];
  };
  return sizes.sort((a, b) => {
    const [ga, na, sa] = rank(a);
    const [gb, nb, sb] = rank(b);
    return ga - gb || na - nb || sa.localeCompare(sb);
  });
}

// re-export for callers building badge rows
export { availableGrades };
