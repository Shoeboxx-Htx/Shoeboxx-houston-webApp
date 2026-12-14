import { CATEGORIES, type Category } from "@/lib/constants";
import type { ShopFilters, SortKey } from "@/lib/queries/products";

export type RawSearchParams = Record<string, string | string[] | undefined>;

const SORTS: SortKey[] = ["for-you", "newest", "price-asc", "price-desc"];

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function list(v: string | string[] | undefined): string[] {
  const s = one(v);
  return s ? s.split(",").map((x) => x.trim()).filter(Boolean) : [];
}

/** Parse URL search params into typed, validated shop filters. */
export function parseShopParams(sp: RawSearchParams): ShopFilters {
  const category = one(sp.category);
  const condition = one(sp.condition);
  const sort = one(sp.sort);
  const min = Number(one(sp.min));
  const max = Number(one(sp.max));
  const q = one(sp.q)?.trim().slice(0, 80);

  return {
    category: CATEGORIES.includes(category as Category)
      ? (category as Category)
      : undefined,
    brands: list(sp.brand),
    sizes: list(sp.size),
    condition: condition === "ds" || condition === "used" ? condition : undefined,
    minPrice: Number.isFinite(min) && min > 0 ? min : undefined,
    maxPrice: Number.isFinite(max) && max > 0 ? max : undefined,
    // Absent = automatic: "For you" when we know the shopper, else newest.
    sort: SORTS.includes(sort as SortKey) ? (sort as SortKey) : undefined,
    q: q || undefined,
  };
}

/** Serialize filters back to a querystring (stable, comma-joined, shareable). */
export function buildShopQuery(f: ShopFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.category) p.set("category", f.category);
  if (f.brands?.length) p.set("brand", f.brands.join(","));
  if (f.sizes?.length) p.set("size", f.sizes.join(","));
  if (f.condition) p.set("condition", f.condition);
  if (f.minPrice != null) p.set("min", String(f.minPrice));
  if (f.maxPrice != null) p.set("max", String(f.maxPrice));
  if (f.sort) p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}
