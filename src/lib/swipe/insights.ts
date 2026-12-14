/**
 * Swipe analytics for the admin (Site v2 plan): demand by style and size,
 * price curves ("80% yes at $300, 35% at $380") and the used-vs-new discount
 * by brand. Pure so it's testable.
 */

export interface SwipeLike {
  product_id: string;
  brand: string;
  size: string | null;
  condition: "new" | "used";
  shown_price: number | null;
  action: "pass" | "like" | "hunt";
  dwell_ms: number | null;
}

export interface StyleDemand {
  productId: string;
  swipes: number;
  yes: number;
  hunts: number;
  yesRate: number;
  slowPasses: number;
  topSizes: { size: string; yes: number }[];
}

export interface PricePoint {
  price: number;
  swipes: number;
  yesRate: number;
}

export interface BrandCondition {
  brand: string;
  newSwipes: number;
  newYesRate: number | null;
  usedSwipes: number;
  usedYesRate: number | null;
  avgNewYesPrice: number | null;
  avgUsedYesPrice: number | null;
  /** 1 - used/new average "yes" price: how much cheaper used must be. */
  impliedDiscount: number | null;
}

/** A slow left swipe: they looked a while, the price was the problem. */
export const SLOW_PASS_MS = 2500;
const isYes = (s: SwipeLike) => s.action !== "pass";
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function styleDemand(rows: SwipeLike[]): StyleDemand[] {
  const by = new Map<string, SwipeLike[]>();
  for (const r of rows) by.set(r.product_id, [...(by.get(r.product_id) ?? []), r]);
  return [...by.entries()]
    .map(([productId, list]) => {
      const sizes = new Map<string, number>();
      for (const r of list) if (isYes(r) && r.size) sizes.set(r.size, (sizes.get(r.size) ?? 0) + 1);
      const yes = list.filter(isYes).length;
      return {
        productId,
        swipes: list.length,
        yes,
        hunts: list.filter((r) => r.action === "hunt").length,
        yesRate: yes / list.length,
        slowPasses: list.filter((r) => r.action === "pass" && (r.dwell_ms ?? 0) >= SLOW_PASS_MS).length,
        topSizes: [...sizes.entries()]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([size, n]) => ({ size, yes: n })),
      };
    })
    .sort((a, b) => b.hunts * 2 + b.yes - (a.hunts * 2 + a.yes));
}

/** Yes-rate by price bucket for one style (or any set of rows). */
export function priceCurve(rows: SwipeLike[], bucket = 25): PricePoint[] {
  const by = new Map<number, SwipeLike[]>();
  for (const r of rows) {
    if (r.shown_price == null) continue;
    const b = Math.round(r.shown_price / bucket) * bucket;
    by.set(b, [...(by.get(b) ?? []), r]);
  }
  return [...by.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([price, list]) => ({ price, swipes: list.length, yesRate: list.filter(isYes).length / list.length }));
}

export function brandConditionGap(rows: SwipeLike[]): BrandCondition[] {
  const by = new Map<string, SwipeLike[]>();
  for (const r of rows) by.set(r.brand, [...(by.get(r.brand) ?? []), r]);
  return [...by.entries()]
    .map(([brand, list]) => {
      const nw = list.filter((r) => r.condition === "new");
      const us = list.filter((r) => r.condition === "used");
      const yesPrice = (xs: SwipeLike[]) => avg(xs.filter((r) => isYes(r) && r.shown_price != null).map((r) => Number(r.shown_price)));
      const n = yesPrice(nw);
      const u = yesPrice(us);
      return {
        brand,
        newSwipes: nw.length,
        newYesRate: nw.length ? nw.filter(isYes).length / nw.length : null,
        usedSwipes: us.length,
        usedYesRate: us.length ? us.filter(isYes).length / us.length : null,
        avgNewYesPrice: n,
        avgUsedYesPrice: u,
        impliedDiscount: n && u ? Math.max(-1, Math.min(1, 1 - u / n)) : null,
      };
    })
    .sort((a, b) => b.newSwipes + b.usedSwipes - (a.newSwipes + a.usedSwipes));
}
