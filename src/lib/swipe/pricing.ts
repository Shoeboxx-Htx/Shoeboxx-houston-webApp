/**
 * Swipe-card prices for styles we don't have right now: "if it came back,
 * here's what it would cost". Never derived from what a pair SOLD for (sold
 * prices stay private).
 *
 * Everyone sees the same price at the same time (no per-person pricing). To
 * learn willingness to pay, the price steps through -10% / list / +10% by
 * calendar week, so the price curves in the admin fill in over time.
 */

/** Default markup over retail for a deadstock comeback when no price is set. */
export const COMEBACK_RETAIL_MULTIPLIER = 1.4;
/** Used = this share of the new price, when no used price is set. */
export const USED_SHARE_OF_NEW = 0.7;
export const PRICE_STEPS = [0.9, 1, 1.1] as const;

export interface PriceableStyle {
  retail_price: number | null;
  comeback_price_new: number | null;
  comeback_price_used: number | null;
}

const round5 = (n: number) => Math.round(n / 5) * 5;

/** ISO-ish week number since epoch (Mondays), same for everyone. */
export function weekIndex(now: Date = new Date()): number {
  return Math.floor((now.getTime() / 86_400_000 + 3) / 7);
}

/** The base comeback price for a condition, or null if we can't price it. */
export function baseComebackPrice(p: PriceableStyle, condition: "new" | "used"): number | null {
  const set = (n: number | null) => (n != null && Number(n) > 0 ? Number(n) : null);
  const fromRetail = set(p.retail_price) != null ? Number(p.retail_price) * COMEBACK_RETAIL_MULTIPLIER : null;
  const newPrice = set(p.comeback_price_new) ?? fromRetail;
  if (condition === "new") return newPrice != null ? round5(newPrice) : null;
  const used = set(p.comeback_price_used) ?? (newPrice != null ? newPrice * USED_SHARE_OF_NEW : null);
  return used != null ? round5(used) : null;
}

/** Price shown on a comeback/discovery card this week. */
export function cardPrice(p: PriceableStyle, condition: "new" | "used", now: Date = new Date()): number | null {
  const base = baseComebackPrice(p, condition);
  if (base == null) return null;
  return round5(base * PRICE_STEPS[weekIndex(now) % PRICE_STEPS.length]);
}
