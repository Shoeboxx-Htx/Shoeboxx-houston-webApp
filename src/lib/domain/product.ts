import type {
  AvailableUnitPublicRow,
  ProductPublicRow,
  UnitPublicRow,
} from "@/lib/types/database";
import {
  CONDITION_META,
  type ConditionGrade,
  CONDITION_GRADES,
} from "@/lib/constants";

/** A product joined with its public units (available + sold, minus removed). */
export interface ProductWithUnits extends ProductPublicRow {
  units: UnitPublicRow[];
}

function isAvailable(u: UnitPublicRow): u is AvailableUnitPublicRow {
  return u.status === "available" && u.asking_price != null;
}

/** Units for sale (the only ones that carry a public price). */
export function availableUnits(p: ProductWithUnits): AvailableUnitPublicRow[] {
  return p.units.filter(isAvailable);
}

/** Sold out = live product with zero available units (vanishes from browsing). */
export function isSoldOut(p: ProductWithUnits): boolean {
  return availableUnits(p).length === 0;
}

/** Scarcity: exactly one available unit for the whole product. */
export function isOneOfOne(p: ProductWithUnits): boolean {
  return availableUnits(p).length === 1;
}

/** Lowest available asking price ("From $X" when multiple units). */
export function fromPrice(p: ProductWithUnits): number | null {
  const prices = availableUnits(p).map((u) => u.asking_price);
  return prices.length ? Math.min(...prices) : null;
}

export function hasMultiplePrices(p: ProductWithUnits): boolean {
  const prices = new Set(availableUnits(p).map((u) => u.asking_price));
  return prices.size > 1;
}

/** Distinct condition grades among available units, ordered best-first. */
export function availableGrades(p: ProductWithUnits): ConditionGrade[] {
  const present = new Set(availableUnits(p).map((u) => u.condition_grade));
  return CONDITION_GRADES.filter((g) => present.has(g));
}

export function hasDeadstock(p: ProductWithUnits): boolean {
  return availableUnits(p).some((u) => u.condition_grade === "DS");
}

export function hasUsed(p: ProductWithUnits): boolean {
  return availableUnits(p).some((u) => CONDITION_META[u.condition_grade].used);
}

/**
 * Selectable options on the product page. Each available unit is its own option
 * (one-of-one), grouped by size and ordered by size then price. The same size
 * can appear twice (e.g. DS 10 and 9/10 10) — both are shown.
 */
export interface UnitOption {
  unitId: string;
  size: string;
  grade: ConditionGrade;
  price: number;
  hasPhotos: boolean;
  notes: string | null;
}

export function unitOptions(p: ProductWithUnits): UnitOption[] {
  return availableUnits(p)
    .map((u) => ({
      unitId: u.id,
      size: u.size,
      grade: u.condition_grade,
      price: u.asking_price,
      hasPhotos: (u.unit_photos?.length ?? 0) > 0,
      notes: u.condition_notes,
    }))
    .sort((a, b) => sizeSortKey(a.size) - sizeSortKey(b.size) || a.price - b.price);
}

/** All distinct available sizes, size-ordered. */
export function availableSizes(p: ProductWithUnits): string[] {
  const sizes = new Set(availableUnits(p).map((u) => u.size));
  return [...sizes].sort((a, b) => sizeSortKey(a) - sizeSortKey(b));
}

const APPAREL_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];

/** Sort key that handles both numeric shoe sizes ("M 10.5") and apparel ("L"). */
export function sizeSortKey(size: string): number {
  const num = size.match(/(\d+(\.\d+)?)/);
  if (num) return parseFloat(num[1]);
  const idx = APPAREL_ORDER.indexOf(size.trim().toUpperCase());
  return idx === -1 ? 999 : 100 + idx;
}

/** "$180 retail — our price $150" savings, when both are known and favorable. */
export function retailDelta(
  p: ProductWithUnits,
): { retail: number; ours: number; savingsPct: number } | null {
  const ours = fromPrice(p);
  if (p.retail_price == null || ours == null) return null;
  if (ours >= p.retail_price) return null;
  return {
    retail: p.retail_price,
    ours,
    savingsPct: Math.round((1 - ours / p.retail_price) * 100),
  };
}

/**
 * Brand + model without saying the brand twice ("Jordan" + "Air Jordan 1"
 * reads "Air Jordan 1"; "Nike" + "Dunk Low" reads "Nike Dunk Low").
 */
export function productName(p: Pick<ProductPublicRow, "brand" | "model">): string {
  const brandWords = p.brand.toLowerCase().split(/\s+x\s+|\s+/).filter(Boolean);
  const model = p.model.toLowerCase();
  return brandWords.some((w) => w.length > 2 && model.includes(w)) ? p.model : `${p.brand} ${p.model}`;
}

export function productTitle(p: ProductPublicRow): string {
  return p.colorway ? `${p.brand} ${p.model} "${p.colorway}"` : `${p.brand} ${p.model}`;
}
