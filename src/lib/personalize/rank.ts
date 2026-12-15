/**
 * "For you" ordering. Pure, so it's testable and the rules live in one place.
 *
 * Guardrails (Site v2 plan, personalization):
 *   - It only REORDERS what everyone can already see. Nothing is hidden, and
 *     prices are never touched — the same pair costs the same for everyone.
 *   - No invented urgency: scores never feed copy like "selling fast".
 *   - Anyone can turn it off (customers.personalize, or pick another sort).
 */
import type { ProductWithUnits } from "@/lib/domain/product";
import { availableUnits } from "@/lib/domain/product";
import { isUsedGrade } from "@/lib/constants";
import { normalizeSize } from "@/lib/sizes";
import type { TasteProfile } from "@/lib/customers/affinity";

export interface ShopperTaste {
  /** Normalized shoe + clothing sizes (normalizeSize()). */
  sizes: string[];
  taste: TasteProfile | null;
}

export const FOR_YOU_WEIGHTS = {
  /** Has an available pair in one of your sizes. */
  inSize: 50,
  /** × brand affinity (0–1). */
  brand: 25,
  /** × model affinity (0–1). */
  model: 15,
  /** Cheapest pair in size sits inside your usual price band. */
  inBand: 8,
  /** Condition matches your used/new stance. */
  condition: 6,
  /** Freshness: full points for today, fading to 0 over 30 days. */
  fresh: 10,
} as const;

const DAY = 86_400_000;

/** Does any available pair come in one of these (normalized) sizes? */
export function hasSizeFor(p: ProductWithUnits, sizes: readonly string[]): boolean {
  if (!sizes.length) return false;
  // Accessories are usually one size: treat them as fitting everyone.
  if (p.category === "accessories") return availableUnits(p).length > 0;
  return availableUnits(p).some((u) => sizes.includes(normalizeSize(u.size)));
}

function pctOf(list: { label: string; pct: number }[] | undefined, label: string): number {
  const hit = list?.find((a) => a.label.toLowerCase() === label.toLowerCase());
  return hit ? hit.pct / 100 : 0;
}

export function forYouScore(p: ProductWithUnits, t: ShopperTaste, now: number = Date.now()): number {
  const w = FOR_YOU_WEIGHTS;
  const units = availableUnits(p);
  if (!units.length) return -Infinity;
  const fitting = t.sizes.length
    ? units.filter((u) => p.category === "accessories" || t.sizes.includes(normalizeSize(u.size)))
    : units;

  let score = 0;
  if (t.sizes.length && fitting.length) score += w.inSize;

  const taste = t.taste;
  if (taste) {
    score += w.brand * pctOf(taste.brands, p.brand);
    const modelKey = p.model.toLowerCase().startsWith(p.brand.toLowerCase()) ? p.model : `${p.brand} ${p.model}`;
    score += w.model * Math.max(pctOf(taste.models, modelKey), pctOf(taste.models, p.model));

    const pool = fitting.length ? fitting : units;
    if (taste.priceBand) {
      const cheapest = Math.min(...pool.map((u) => u.asking_price));
      const { low, high } = taste.priceBand;
      const slack = Math.max(25, (high - low) * 0.25);
      if (cheapest >= low - slack && cheapest <= high + slack) score += w.inBand;
    }
    const anyUsed = pool.some((u) => isUsedGrade(u.condition_grade));
    const anyNew = pool.some((u) => !isUsedGrade(u.condition_grade));
    if (taste.usedStance === "new_only" && anyNew) score += w.condition;
    if (taste.usedStance === "prefers_used" && anyUsed) score += w.condition;
    if (taste.usedStance === "used_ok") score += w.condition / 2;
  }

  const newest = Math.max(...units.map((u) => +new Date(u.created_at)), +new Date(p.created_at));
  const ageDays = Math.max(0, (now - newest) / DAY);
  score += w.fresh * Math.max(0, 1 - ageDays / 30);
  return score;
}

/** Is there enough to personalize on? Otherwise "newest" is the honest default. */
export function canPersonalize(t: ShopperTaste | null): t is ShopperTaste {
  return !!t && (t.sizes.length > 0 || (t.taste?.signals ?? 0) >= 3);
}

/** Stable sort by score, ties broken newest-first. */
export function rankForYou(list: ProductWithUnits[], t: ShopperTaste, now: number = Date.now()): ProductWithUnits[] {
  return list
    .map((p) => ({ p, s: forYouScore(p, t, now) }))
    .sort((a, b) => b.s - a.s || +new Date(b.p.created_at) - +new Date(a.p.created_at))
    .map((x) => x.p);
}

/**
 * New in the last `days` and available in one of their sizes, best matches
 * first. Used by the home rail and the weekly email.
 */
export function newInYourSize(
  list: ProductWithUnits[],
  t: ShopperTaste,
  days = 7,
  now: number = Date.now(),
): ProductWithUnits[] {
  const since = now - days * DAY;
  const fresh = list.filter(
    (p) =>
      hasSizeFor(p, t.sizes) &&
      availableUnits(p).some(
        (u) =>
          +new Date(u.created_at) >= since &&
          (p.category === "accessories" || t.sizes.includes(normalizeSize(u.size))),
      ),
  );
  return rankForYou(fresh, t, now);
}
