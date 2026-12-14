import { sizesMatch } from "@/lib/sizes";
import type { ConditionGrade, HuntConditionPref } from "@/lib/constants";

export interface HuntEntryLike {
  size: string | null;
  condition_pref: HuntConditionPref;
  max_price: number | string | null;
  status: string;
  expires_at: string | null;
}

export interface ListedUnitLike {
  size: string;
  condition_grade: ConditionGrade;
  asking_price: number | string;
}

/**
 * Does a newly listed pair satisfy a Hunt List entry? Same style is checked by
 * the caller (entries are fetched per product). Size null = any size.
 */
export function entryMatchesUnit(e: HuntEntryLike, u: ListedUnitLike, now: Date = new Date()): boolean {
  if (e.status !== "open") return false;
  if (e.expires_at && new Date(e.expires_at) <= now) return false;
  if (e.size && !sizesMatch(e.size, u.size)) return false;
  const used = u.condition_grade !== "DS";
  if (e.condition_pref === "new" && used) return false;
  if (e.condition_pref === "used" && !used) return false;
  if (e.max_price != null && Number(e.max_price) < Number(u.asking_price)) return false;
  return true;
}

export interface DemandEntryLike {
  product_id: string | null;
  size: string | null;
  condition_pref: HuntConditionPref;
  max_price: number | string | null;
  source: string;
  created_at: string;
}

export interface DemandRow {
  productId: string;
  size: string | null;
  waiting: number;
  maxPrices: number[];
  medianMax: number | null;
  conditions: Record<HuntConditionPref, number>;
  sources: Record<string, number>;
  oldest: string;
}

/**
 * The owner's buying list: open entries grouped by style + size, most
 * wanted first. "Any size" entries are their own row.
 */
export function demandBoard(entries: DemandEntryLike[]): DemandRow[] {
  const groups = new Map<string, DemandRow>();
  for (const e of entries) {
    if (!e.product_id) continue;
    const size = e.size ? e.size : null;
    const key = `${e.product_id}|${size ?? ""}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        productId: e.product_id,
        size,
        waiting: 0,
        maxPrices: [],
        medianMax: null,
        conditions: { any: 0, new: 0, used: 0 },
        sources: {},
        oldest: e.created_at,
      };
      groups.set(key, g);
    }
    g.waiting++;
    if (e.max_price != null) g.maxPrices.push(Number(e.max_price));
    g.conditions[e.condition_pref]++;
    g.sources[e.source] = (g.sources[e.source] ?? 0) + 1;
    if (e.created_at < g.oldest) g.oldest = e.created_at;
  }
  for (const g of groups.values()) {
    const p = [...g.maxPrices].sort((a, b) => a - b);
    g.maxPrices = p;
    g.medianMax = p.length ? (p.length % 2 ? p[(p.length - 1) / 2] : (p[p.length / 2 - 1] + p[p.length / 2]) / 2) : null;
  }
  return [...groups.values()].sort((a, b) => b.waiting - a.waiting || a.oldest.localeCompare(b.oldest));
}
