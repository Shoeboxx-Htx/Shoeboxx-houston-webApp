/**
 * Shop filtering, facets and sorting over the public catalog. Pure (no I/O),
 * so the rules are testable; getShop() in queries/products.ts feeds it.
 */
import type { ProductPublicRow } from "@/lib/types/database";
import { type ProductWithUnits, availableUnits, fromPrice, availableSizes } from "@/lib/domain/product";
import { deeperFilterCount, type ShopFacets, type ShopFilters, type SortKey } from "@/lib/shop-params";
import { normalizeSize } from "@/lib/sizes";
import { styleAttributes, type Cut, type StyleAttributes } from "@/lib/taste/attributes";

const CUT_ORDER: Cut[] = ["high", "mid", "low"];
/** Colors in a fixed, familiar order rather than A-Z. */
const COLOR_ORDER = ["black", "white", "grey", "cream", "earth", "red", "orange", "yellow", "green", "blue", "purple", "pink", "metallic", "multi"];
/** Materials worth filtering on; the rest are too rare to earn a checkbox. */
const MATERIAL_MIN = 2;

const attrCache = new WeakMap<ProductWithUnits, StyleAttributes>();
export function attrsOf(p: ProductWithUnits): StyleAttributes {
  let a = attrCache.get(p);
  if (!a) {
    a = styleAttributes(p);
    attrCache.set(p, a);
  }
  return a;
}

/** A silhouette name fit for a filter ("Jordan (other)" is not). */
function filterableModel(a: StyleAttributes): string | null {
  return a.silhouette && !/\(other\)|\//.test(a.silhouette) ? a.silhouette : null;
}

/** Facets for the filter panel, from the category scope (before finer filters). */
export function shopFacets(scope: ProductWithUnits[], filters: ShopFilters): ShopFacets {
  // Facets reflect the category scope (before the finer filters).
  const brands = [...new Set(scope.map((p) => p.brand))].sort();
  const sizeSet = new Set<string>();
  const cutSet = new Set<Cut>();
  const modelCount = new Map<string, number>();
  const colorSet = new Set<string>();
  const materialCount = new Map<string, number>();
  let lo = Infinity;
  let hi = 0;
  for (const p of scope) {
    for (const s of availableSizes(p)) sizeSet.add(s);
    for (const u of availableUnits(p)) {
      lo = Math.min(lo, u.asking_price);
      hi = Math.max(hi, u.asking_price);
    }
    const a = attrsOf(p);
    if (a.cut) cutSet.add(a.cut);
    const m = filterableModel(a);
    if (m) modelCount.set(m, (modelCount.get(m) ?? 0) + 1);
    for (const c of a.colors) colorSet.add(c);
    for (const mat of a.materials) materialCount.set(mat, (materialCount.get(mat) ?? 0) + 1);
  }
  const priceRange: [number, number] = [
    Number.isFinite(lo) ? Math.floor(lo) : 0,
    hi ? Math.ceil(hi) : 0,
  ];

  const facets: ShopFacets = {
    brands,
    sizes: sortSizes([...sizeSet]),
    priceRange,
    cuts: CUT_ORDER.filter((c) => cutSet.has(c)),
    // Most stocked first, then A-Z; capped so the list stays scannable.
    models: [...modelCount.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([m]) => m),
    colors: COLOR_ORDER.filter((c) => colorSet.has(c)),
    materials: [...materialCount.entries()]
      .filter(([mat, n]) => n >= MATERIAL_MIN || filters.materials?.includes(mat))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([m]) => m),
  };
  // Keep anything currently selected visible so it can be unticked.
  for (const m of filters.models ?? []) if (!facets.models.includes(m)) facets.models.push(m);

  return facets;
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

export function matches(p: ProductWithUnits, f: ShopFilters): boolean {
  if (f.q && !matchesQuery(p, f.q)) return false;
  if (f.brands?.length && !f.brands.includes(p.brand)) return false;

  if (deeperFilterCount(f) > 0) {
    const a = attrsOf(p);
    if (f.cuts?.length && !(a.cut && f.cuts.includes(a.cut))) return false;
    if (f.models?.length && !(a.silhouette && f.models.includes(a.silhouette))) return false;
    // Within a group it's "any of"; across groups it's "all of".
    if (f.colors?.length && !f.colors.some((c) => a.colors.includes(c))) return false;
    if (f.materials?.length && !f.materials.some((m) => a.materials.includes(m))) return false;
  }

  // Unit-level filters must be satisfied by at least one available unit.
  const units = availableUnits(p);
  const ok = units.some((u) => {
    if (f.sizes?.length && !f.sizes.some((s) => s === u.size || normalizeSize(s) === normalizeSize(u.size)))
      return false;
    if (f.condition === "ds" && u.condition_grade !== "DS") return false;
    if (f.condition === "used" && u.condition_grade === "DS") return false;
    if (f.minPrice != null && u.asking_price < f.minPrice) return false;
    if (f.maxPrice != null && u.asking_price > f.maxPrice) return false;
    return true;
  });
  return ok;
}

export function sortProducts(list: ProductWithUnits[], sort: SortKey): ProductWithUnits[] {
  const copy = [...list];
  switch (sort) {
    case "price-asc":
      return copy.sort((a, b) => (fromPrice(a) ?? 0) - (fromPrice(b) ?? 0));
    case "price-desc":
      return copy.sort((a, b) => (fromPrice(b) ?? 0) - (fromPrice(a) ?? 0));
    case "newest":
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
