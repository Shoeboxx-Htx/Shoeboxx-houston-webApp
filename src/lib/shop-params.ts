import { CATEGORIES, CONDITION_GRADES, USED_GRADES, type Category, type ConditionGrade } from "@/lib/constants";
import type { Cut } from "@/lib/taste/attributes";

// ---------------------------------------------------------------------------
// Shop filter types (pure: safe to import from client components)
// ---------------------------------------------------------------------------
export type SortKey = "newest" | "price-asc" | "price-desc";

export interface ShopFilters {
  category?: Category;
  brands?: string[];
  sizes?: string[];
  /** Condition grades ("DS", "VNDS", "9/10", "8/10"). Old `condition=ds|used` links map here. */
  grades?: ConditionGrade[];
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
  /** Collabs: "Travis Scott", "Off-White"… */
  collabs?: string[];
  /** Aesthetic: "basketball heritage", "runner", "skate"… */
  styles?: string[];
  /** Only pairs priced below their retail price. */
  belowRetail?: boolean;
  /** Only pairs added in the last JUST_IN_DAYS days. */
  justIn?: boolean;
}

/** Shopper-friendly names for the condition grades. */
export const GRADE_LABELS: Record<ConditionGrade, string> = {
  DS: "Brand new (DS)",
  VNDS: "Like new (VNDS)",
  "9/10": "Lightly worn (9/10)",
  "8/10": "Worn (8/10)",
};

/** "Just in" = added in the last two weeks. */
export const JUST_IN_DAYS = 14;

export interface ShopFacets {
  brands: string[];
  sizes: string[];
  priceRange: [number, number];
  /** Only values that at least one item in scope has. */
  cuts: Cut[];
  models: string[];
  colors: string[];
  materials: string[];
  collabs: string[];
  styles: string[];
  /** Grades that at least one pair in scope has, best first. */
  grades: ConditionGrade[];
  /** How many styles in scope are below retail / just in (0 hides the option). */
  belowRetail: number;
  justIn: number;
}

/** Number of the optional deeper filters in use (for "More filters" badges). */
export function deeperFilterCount(f: ShopFilters): number {
  return (
    (f.cuts?.length ?? 0) +
    (f.models?.length ?? 0) +
    (f.colors?.length ?? 0) +
    (f.materials?.length ?? 0) +
    (f.collabs?.length ?? 0) +
    (f.styles?.length ?? 0)
  );
}

/** Every filter in use, for the "Clear (n)" count. */
export function activeFilterCount(f: ShopFilters): number {
  return (
    (f.brands?.length ?? 0) +
    (f.sizes?.length ?? 0) +
    (f.grades?.length ?? 0) +
    (f.minPrice != null ? 1 : 0) +
    (f.maxPrice != null ? 1 : 0) +
    (f.belowRetail ? 1 : 0) +
    (f.justIn ? 1 : 0) +
    deeperFilterCount(f)
  );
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
  const grades = list(sp.grade).filter((g): g is ConditionGrade => (CONDITION_GRADES as readonly string[]).includes(g));
  if (!grades.length && condition === "ds") grades.push("DS");
  if (!grades.length && condition === "used") grades.push(...USED_GRADES);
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
    grades: CONDITION_GRADES.filter((g) => grades.includes(g)),
    minPrice: Number.isFinite(min) && min > 0 ? min : undefined,
    maxPrice: Number.isFinite(max) && max > 0 ? max : undefined,
    sort: SORTS.includes(sort as SortKey) ? (sort as SortKey) : undefined,
    q: q || undefined,
    cuts: list(sp.height).filter((c): c is Cut => CUTS.includes(c as Cut)),
    models: list(sp.model),
    colors: list(sp.color).map((c) => c.toLowerCase()),
    materials: list(sp.material),
    collabs: list(sp.collab),
    styles: list(sp.style),
    belowRetail: one(sp.deal) === "below-retail" || undefined,
    justIn: one(sp.new) === "1" || undefined,
  };
}

/** Serialize filters back to a querystring (stable, comma-joined, shareable). */
export function buildShopQuery(f: ShopFilters): string {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.category) p.set("category", f.category);
  if (f.brands?.length) p.set("brand", f.brands.join(","));
  if (f.sizes?.length) p.set("size", f.sizes.join(","));
  if (f.grades?.length) p.set("grade", f.grades.join(","));
  if (f.minPrice != null) p.set("min", String(f.minPrice));
  if (f.maxPrice != null) p.set("max", String(f.maxPrice));
  if (f.cuts?.length) p.set("height", f.cuts.join(","));
  if (f.models?.length) p.set("model", f.models.join(","));
  if (f.colors?.length) p.set("color", f.colors.join(","));
  if (f.materials?.length) p.set("material", f.materials.join(","));
  if (f.collabs?.length) p.set("collab", f.collabs.join(","));
  if (f.styles?.length) p.set("style", f.styles.join(","));
  if (f.belowRetail) p.set("deal", "below-retail");
  if (f.justIn) p.set("new", "1");
  if (f.sort) p.set("sort", f.sort);
  const s = p.toString();
  return s ? `?${s}` : "";
}
