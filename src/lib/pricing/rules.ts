/**
 * Pricing formulas (no I/O, unit-tested). These answer on their own when
 * Claude isn't configured, and they bound what Claude may suggest.
 *
 * Data layers (Site v2 plan): 1) the store's own sales, 2) demand signals
 * (Hunt List, swipes, views), 3) the owner's market comp. Sold prices are
 * used here for STAFF suggestions only — never shown publicly.
 */

export const PRICING = {
  /** Target margin on a trade-in (share of the expected sale price). ⚠️ OWNER TO CONFIRM */
  tradeInTargetMargin: 0.25,
  /** Cost of shelf time per day, as a share of the sale price (cash tied up, space). */
  holdingCostPerDay: 0.002,
  /** Expected days to sell when the store has no history for the style or brand. */
  defaultDaysToSell: 30,
  /** Never suggest a listing price below cost x this. */
  minMarkupOverCost: 1.1,
  /** Deadstock comeback markup over retail when there's nothing better (matches swipe pricing). */
  retailMarkupNew: 1.4,
  /** Used pairs priced at this share of the new price when there's nothing better. */
  usedShareOfNew: 0.7,
} as const;

export interface Sale {
  price: number;
  size: string | null;
  used: boolean;
  daysToSell: number | null;
  soldAt: string;
}

export interface PricingSignals {
  title: string;
  brand: string;
  category: string;
  size: string | null;
  used: boolean;
  grade: string | null;
  retailPrice: number | null;
  marketComp: number | null;
  costBasis: number | null;
  currentPrice: number | null;
  /** Same style, sold by this store. */
  styleSales: Sale[];
  /** Same brand + category, sold by this store (last year). */
  brandSales: Sale[];
  /** Hunt List: people waiting for this style (and this size), with max prices. */
  waitingStyle: number;
  waitingSize: number;
  waitingMaxPrices: number[];
  /** Swipe deck answers on this style: price shown -> liked or not. */
  swipes: { price: number; liked: boolean }[];
  views14d: number;
  /** Other pairs of this style + size in stock right now. */
  sameSizeInStock: number;
}

export interface ListingSuggestion {
  suggested: number;
  low: number;
  high: number;
  reason: string;
  confidence: "low" | "medium" | "high";
  expectedDaysToSell: number;
}

export const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);
const floor5 = (n: number) => Math.max(0, Math.floor(n / 5) * 5);

export function median(xs: number[]): number | null {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length === 0) return null;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

function sizeNum(s: string | null): number | null {
  if (!s) return null;
  const m = s.match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
}

/** Sales close to this pair: same condition class, size within a half size when possible. */
export function closeComps(sales: Sale[], size: string | null, used: boolean): Sale[] {
  const sameClass = sales.filter((s) => s.used === used);
  const n = sizeNum(size);
  if (n == null) return sameClass;
  const near = sameClass.filter((s) => {
    const k = sizeNum(s.size);
    return k != null && Math.abs(k - n) <= 0.5;
  });
  return near.length >= 2 ? near : sameClass;
}

/** Median days to sell: this style, else the brand, else the default. */
export function expectedDaysToSell(sig: Pick<PricingSignals, "styleSales" | "brandSales" | "size" | "used">): number {
  const days = (xs: Sale[]) => xs.map((s) => s.daysToSell).filter((d): d is number => d != null && d >= 0);
  const style = median(days(closeComps(sig.styleSales, sig.size, sig.used)));
  if (style != null && days(sig.styleSales).length >= 2) return Math.max(1, Math.round(style));
  const brand = median(days(closeComps(sig.brandSales, sig.size, sig.used)));
  if (brand != null && days(sig.brandSales).length >= 3) return Math.max(1, Math.round(brand));
  return PRICING.defaultDaysToSell;
}

/** Share of swipes that said yes at or above a price, or null with too few answers. */
export function yesRateAtOrAbove(swipes: PricingSignals["swipes"], price: number): number | null {
  const at = swipes.filter((s) => s.price >= price * 0.95);
  if (at.length < 5) return null;
  return at.filter((s) => s.liked).length / at.length;
}

/** The formula's listing price, with a one-line reason. */
export function listingRule(sig: PricingSignals): ListingSuggestion {
  const comps = closeComps(sig.styleSales, sig.size, sig.used).slice(0, 10);
  const compMedian = median(comps.map((c) => c.price));
  const why: string[] = [];
  let base: number | null = null;
  let confidence: ListingSuggestion["confidence"] = "low";

  if (compMedian != null && comps.length >= 2) {
    base = compMedian;
    confidence = comps.length >= 3 ? "high" : "medium";
    const days = median(comps.map((c) => c.daysToSell).filter((d): d is number => d != null));
    why.push(
      `last ${comps.length} sold ${round5(Math.min(...comps.map((c) => c.price)))}–${round5(Math.max(...comps.map((c) => c.price)))}` +
        (days != null ? ` in ~${Math.round(days)}d` : ""),
    );
  }
  if (sig.marketComp != null && sig.marketComp > 0) {
    base = base == null ? sig.marketComp : base * 0.6 + sig.marketComp * 0.4;
    if (confidence === "low") confidence = "medium";
    why.push(`market comp ${round5(sig.marketComp)}`);
  }
  if (base == null && sig.retailPrice != null && sig.retailPrice > 0) {
    const fresh = sig.retailPrice * PRICING.retailMarkupNew;
    base = sig.used ? fresh * PRICING.usedShareOfNew : fresh;
    why.push(`retail ${round5(sig.retailPrice)} ×${sig.used ? (PRICING.retailMarkupNew * PRICING.usedShareOfNew).toFixed(2) : PRICING.retailMarkupNew}`);
  }
  if (base == null && sig.costBasis != null && sig.costBasis > 0) {
    base = sig.costBasis * 1.35;
    why.push("cost +35% (no comps yet)");
  }
  if (base == null && sig.currentPrice != null) {
    base = sig.currentPrice;
    why.push("no history — kept current price");
  }
  if (base == null) base = 100;

  // Demand.
  let adj = 1;
  if (sig.waitingSize >= 5 || sig.waitingStyle >= 8) {
    adj += 0.08;
    why.push(`${sig.waitingSize || sig.waitingStyle} waiting`);
  } else if (sig.waitingSize >= 2 || sig.waitingStyle >= 3) {
    adj += 0.04;
    why.push(`${sig.waitingSize || sig.waitingStyle} waiting`);
  }
  const days = expectedDaysToSell(sig);
  if (days <= 7) adj += 0.04;
  else if (days >= 45) {
    adj -= 0.05;
    why.push(`slow seller (~${days}d)`);
  }
  if (sig.sameSizeInStock >= 2) {
    adj -= 0.03;
    why.push(`${sig.sameSizeInStock} more in this size`);
  }
  let suggested = base * adj;

  // Hunt List max prices: don't price far above what most waiting people said.
  const maxMedian = median(sig.waitingMaxPrices);
  if (maxMedian != null && sig.waitingMaxPrices.length >= 3 && suggested > maxMedian * 1.15) {
    suggested = maxMedian * 1.1;
    why.push(`waiting buyers cap ~${round5(maxMedian)}`);
  }

  const floor = sig.costBasis != null && sig.costBasis > 0 ? sig.costBasis * PRICING.minMarkupOverCost : 0;
  if (suggested < floor) {
    suggested = floor;
    why.push("held at cost floor");
  }
  suggested = round5(suggested);
  return {
    suggested,
    low: round5(suggested * 0.93),
    high: round5(suggested * 1.07),
    reason: why.length ? why.join(", ") : "no history yet — starting point",
    confidence,
    expectedDaysToSell: days,
  };
}

/** Keep an AI answer inside sane bounds around the formula. */
export function boundSuggestion(ai: number, rule: number, cost: number | null): number {
  const floor = cost != null && cost > 0 ? cost * PRICING.minMarkupOverCost : 0;
  const clamped = Math.min(rule * 1.6, Math.max(rule * 0.6, ai));
  return round5(Math.max(floor, clamped));
}

export interface TradeInQuote {
  predictedSale: number;
  expectedDays: number;
  margin: number;
  holdingCost: number;
  maxCash: number;
  credit: number;
  explanation: string;
}

/**
 * Max trade-in offer = predicted sale price - target margin - cost of the
 * expected days on the shelf. Credit = cash + bonus.
 */
export function tradeInRule(opts: {
  predictedSale: number;
  expectedDays: number;
  creditBonus: number;
  targetMargin?: number;
  holdingPerDay?: number;
}): TradeInQuote {
  const m = opts.targetMargin ?? PRICING.tradeInTargetMargin;
  const h = opts.holdingPerDay ?? PRICING.holdingCostPerDay;
  const margin = opts.predictedSale * m;
  const holdingCost = opts.predictedSale * h * opts.expectedDays;
  const maxCash = floor5(Math.max(0, opts.predictedSale - margin - holdingCost));
  const credit = floor5(maxCash * (1 + opts.creditBonus));
  return {
    predictedSale: round5(opts.predictedSale),
    expectedDays: opts.expectedDays,
    margin: Math.round(margin),
    holdingCost: Math.round(holdingCost),
    maxCash,
    credit,
    explanation: `Sells ~${round5(opts.predictedSale)} in ~${opts.expectedDays}d − ${Math.round(m * 100)}% margin (${Math.round(margin)}) − shelf time (${Math.round(holdingCost)}) = ${maxCash} cash max`,
  };
}

export interface MarkdownStep {
  afterDays: number;
  price: number;
}

/**
 * Markdown schedule for a pair past its expected time to sell: -10% now,
 * -15% in two weeks, -20% in four, never below cost + 5%.
 */
export function markdownRule(opts: {
  currentPrice: number;
  costBasis: number | null;
  daysListed: number;
  expectedDays: number;
}): { stale: boolean; steps: MarkdownStep[] } {
  const stale = opts.daysListed > opts.expectedDays * 1.25 && opts.daysListed >= 14;
  if (!stale) return { stale: false, steps: [] };
  const floor = opts.costBasis != null && opts.costBasis > 0 ? opts.costBasis * 1.05 : 0;
  const steps = [
    { afterDays: 0, price: opts.currentPrice * 0.9 },
    { afterDays: 14, price: opts.currentPrice * 0.85 },
    { afterDays: 28, price: opts.currentPrice * 0.8 },
  ]
    .map((s) => ({ afterDays: s.afterDays, price: Math.max(round5(floor), round5(s.price)) }))
    .filter((s, i, arr) => s.price < opts.currentPrice && (i === 0 || s.price < arr[i - 1].price));
  return { stale: steps.length > 0, steps };
}
