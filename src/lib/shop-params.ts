import { CATEGORIES, type Category } from "@/lib/constants";
import type { Cut } from "@/lib/taste/attributes";

// ---------------------------------------------------------------------------
// Shop filter types (pure: safe to import from client components)
// ---------------------------------------------------------------------------
export type SortKey = "newest" | "price-asc" | "price-desc";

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
  // ---- optional deeper filters (style attributes, 0050) ----
  /** High / mid / low top (sneakers). */
  cuts?: Cut[];
  /** Silhouette family: "Jordan 1", "Dunk", "Samba"… */
  models?: string[];
  /** Color families: "black", "earth", "cream"… */
  colors?: string[];
  materials?: string[];
}

export interface ShopFacets {
  brands: string[];
  sizes: string[];
  priceRange: [number, number];
  /** Only values that at least one item in scope has. */
  cuts: Cut[];
  models: string[];
  colors: string[];
  materials: string[];
}

/** Number of the optional deeper filters in use (for "More filters" badges). */
export function deeperFilterCount(f: ShopFilters): number {
  return (f.cuts?.length ?? 0) + (f.models?.length ?? 0) + (f.colors?.length ?? 0) + (f.materials?.length ?? 0);
}


export type RawSearchParams = Record<string, string | string[] | undefined>;

const SORTS: SortKey[] = ["newest", "price-asc", "price-desc"];
const CUTS: Cut[] = ["high", "mid", "low"];

function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

function list(v: string | string[] | undefined): string[] {
  const s = one(v);
  return s ? [...new Set(s.split(",").map((x) => x.trim().slice(0, 40)).filter(Boolean))].slice(0, 20) : [];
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
    sort: SORTS.includes(sort as SortKey) ? (sort as SortKey) : undefined,
    q: q || undefined,
    cuts: list(sp.height).filter((c): c is Cut => CUTS.includes(c as Cut)),
    models: list(sp.model),
    colors: list(sp.color).map((c) => c.toLowerCase()),
    materials: list(sp.material),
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
  if (f.cuts?.length) p.set("height", f.cuts.join(","));
  if (f.models?.length) p.set("model", f.models.join(","));
  if (f.colors?.length) p.set("color", f.colors.join(","));
  if (f.materials?.length) p.set("material", f.materials.join(","));
  if (f.sort) p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}
