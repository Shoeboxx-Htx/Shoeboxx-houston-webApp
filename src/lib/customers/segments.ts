/**
 * Customer segments (Site v2 plan). Pure functions over customer_summary so
 * they're testable and the thresholds live in one place.
 */

export const SEGMENTS = ["vip", "slipping", "window_shopper", "trade_in", "hunter", "new"] as const;
export type Segment = (typeof SEGMENTS)[number];

export const SEGMENT_META: Record<Segment, { label: string; hint: string }> = {
  vip: { label: "VIP", hint: "Best customers: $1,000+ lifetime or 3+ purchases" },
  slipping: { label: "Slipping", hint: "Usually buys on a rhythm and is now well overdue" },
  window_shopper: { label: "Window shopper", hint: "Lots of views in 30 days, never bought" },
  trade_in: { label: "Trade-in candidate", hint: "Buys often, has never sold to the store" },
  hunter: { label: "Hunting", hint: "Has open Hunt List entries" },
  new: { label: "New", hint: "Joined in the last 14 days" },
};

export const SEGMENT_RULES = {
  vipSpend: 1000,
  vipPurchases: 3,
  slippingMinPurchases: 2,
  slippingMinDays: 21,
  slippingGapMultiple: 2,
  windowShopperViews30d: 10,
  tradeInMinPurchases: 3,
  newDays: 14,
} as const;

export interface SummaryLike {
  created_at: string;
  purchases: number;
  spend: number | string;
  first_purchase_at: string | null;
  last_purchase_at: string | null;
  views_30d: number;
  sell_offers: number;
  open_hunts?: number;
}

const DAY = 86_400_000;

/** Average days between purchases, or null with fewer than 2. */
export function purchaseRhythmDays(s: SummaryLike): number | null {
  if (s.purchases < 2 || !s.first_purchase_at || !s.last_purchase_at) return null;
  const span = (+new Date(s.last_purchase_at) - +new Date(s.first_purchase_at)) / DAY;
  return Math.max(1, Math.round(span / (s.purchases - 1)));
}

/** When they'd be expected to buy again, from their rhythm. */
export function nextPurchaseDue(s: SummaryLike): Date | null {
  const gap = purchaseRhythmDays(s);
  if (gap == null || !s.last_purchase_at) return null;
  return new Date(+new Date(s.last_purchase_at) + gap * DAY);
}

export function segmentsFor(s: SummaryLike, now: Date = new Date()): Segment[] {
  const r = SEGMENT_RULES;
  const out: Segment[] = [];
  const spend = Number(s.spend) || 0;
  if (spend >= r.vipSpend || s.purchases >= r.vipPurchases) out.push("vip");

  const gap = purchaseRhythmDays(s);
  if (gap != null && s.purchases >= r.slippingMinPurchases && s.last_purchase_at) {
    const since = (+now - +new Date(s.last_purchase_at)) / DAY;
    if (since > Math.max(gap * r.slippingGapMultiple, r.slippingMinDays)) out.push("slipping");
  }
  if (s.purchases === 0 && s.views_30d >= r.windowShopperViews30d) out.push("window_shopper");
  if (s.purchases >= r.tradeInMinPurchases && s.sell_offers === 0) out.push("trade_in");
  if ((s.open_hunts ?? 0) > 0) out.push("hunter");
  if ((+now - +new Date(s.created_at)) / DAY <= r.newDays) out.push("new");
  return out;
}

/** "3 weeks ago" style, for the register line. */
export function agoText(iso: string | null, now: Date = new Date()): string {
  if (!iso) return "never";
  const days = Math.floor((+now - +new Date(iso)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}
