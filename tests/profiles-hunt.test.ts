import { describe, expect, it } from "vitest";
import { agoText, nextPurchaseDue, purchaseRhythmDays, segmentsFor } from "@/lib/customers/segments";
import { tasteProfile } from "@/lib/customers/affinity";
import { demandBoard, entryMatchesUnit } from "@/lib/hunt/rules";

const NOW = new Date("2026-12-14T12:00:00Z");
const daysAgo = (d: number) => new Date(+NOW - d * 86_400_000).toISOString();

describe("segments", () => {
  const base = {
    created_at: daysAgo(200),
    purchases: 0,
    spend: 0,
    first_purchase_at: null,
    last_purchase_at: null,
    views_30d: 0,
    sell_offers: 0,
  };
  it("VIP by spend or purchase count", () => {
    expect(segmentsFor({ ...base, purchases: 1, spend: 1200, first_purchase_at: daysAgo(5), last_purchase_at: daysAgo(5) }, NOW)).toContain("vip");
    expect(segmentsFor({ ...base, purchases: 3, spend: 600, first_purchase_at: daysAgo(40), last_purchase_at: daysAgo(2) }, NOW)).toContain("vip");
    expect(segmentsFor({ ...base, purchases: 1, spend: 300 }, NOW)).not.toContain("vip");
  });
  it("Slipping: buys every 3 weeks, nothing for 7", () => {
    const s = { ...base, purchases: 4, spend: 900, first_purchase_at: daysAgo(112), last_purchase_at: daysAgo(49) };
    expect(purchaseRhythmDays(s)).toBe(21);
    expect(segmentsFor(s, NOW)).toContain("slipping");
    expect(segmentsFor({ ...s, last_purchase_at: daysAgo(20), first_purchase_at: daysAgo(83) }, NOW)).not.toContain("slipping");
  });
  it("Window shopper: lots of views, no purchases", () => {
    expect(segmentsFor({ ...base, views_30d: 12 }, NOW)).toContain("window_shopper");
    expect(segmentsFor({ ...base, views_30d: 12, purchases: 1, spend: 100 }, NOW)).not.toContain("window_shopper");
  });
  it("Trade-in candidate: buys often, never sold to us", () => {
    const s = { ...base, purchases: 3, spend: 700, first_purchase_at: daysAgo(60), last_purchase_at: daysAgo(3) };
    expect(segmentsFor(s, NOW)).toContain("trade_in");
    expect(segmentsFor({ ...s, sell_offers: 1 }, NOW)).not.toContain("trade_in");
  });
  it("New and hunting", () => {
    expect(segmentsFor({ ...base, created_at: daysAgo(3), open_hunts: 2 }, NOW)).toEqual(["hunter", "new"]);
  });
  it("next purchase due + ago text", () => {
    const s = { ...base, purchases: 2, spend: 400, first_purchase_at: daysAgo(30), last_purchase_at: daysAgo(10) };
    expect(nextPurchaseDue(s)?.toISOString()).toBe(new Date(+NOW + 10 * 86_400_000).toISOString());
    expect(agoText(daysAgo(21), NOW)).toBe("3 weeks ago");
    expect(agoText(null, NOW)).toBe("never");
  });
});

describe("taste profile", () => {
  it("ranks brands, finds the price band and used stance", () => {
    const t = tasteProfile([
      { kind: "purchase", brand: "Jordan", model: "1 Retro High", price: 320, condition: "used" },
      { kind: "swipe_like", brand: "Jordan", model: "4 Retro", price: 280, condition: "used" },
      { kind: "swipe_hunt", brand: "Jordan", model: "1 Retro High", price: 350, condition: "new" },
      { kind: "swipe_like", brand: "Nike", model: "Dunk Low", price: 180, condition: "used" },
      { kind: "swipe_pass", brand: "Yeezy", model: "350", price: 250, condition: "new" },
      { kind: "view", brand: "Nike", model: "Dunk Low" },
    ]);
    expect(t.brands[0].label).toBe("Jordan");
    expect(t.brands[0].pct).toBe(100);
    expect(t.brands.find((b) => b.label === "Yeezy")).toBeUndefined();
    expect(t.models[0].label).toBe("Jordan 1 Retro High");
    expect(t.priceBand).toEqual({ low: 260, high: 330 });
    expect(t.usedStance).toBe("prefers_used");
    expect(t.summary).toContain("Jordan");
  });
  it("is honest with no data", () => {
    const t = tasteProfile([]);
    expect(t.summary).toBe("Still learning your taste");
    expect(t.priceBand).toBeNull();
    expect(t.usedStance).toBe("unknown");
  });
});

describe("Hunt List matching", () => {
  const entry = { size: "10.5", condition_pref: "any" as const, max_price: 350, status: "open", expires_at: daysAgo(-30) };
  const unit = { size: "M 10.5", condition_grade: "VNDS" as const, asking_price: 300 };
  it("matches size (normalized), condition and price", () => {
    expect(entryMatchesUnit(entry, unit, NOW)).toBe(true);
    expect(entryMatchesUnit({ ...entry, size: null }, unit, NOW)).toBe(true);
    expect(entryMatchesUnit({ ...entry, size: "11" }, unit, NOW)).toBe(false);
    expect(entryMatchesUnit({ ...entry, condition_pref: "new" }, unit, NOW)).toBe(false);
    expect(entryMatchesUnit({ ...entry, condition_pref: "used" }, unit, NOW)).toBe(true);
    expect(entryMatchesUnit({ ...entry, condition_pref: "used" }, { ...unit, condition_grade: "DS" }, NOW)).toBe(false);
    expect(entryMatchesUnit({ ...entry, max_price: 299 }, unit, NOW)).toBe(false);
    expect(entryMatchesUnit({ ...entry, max_price: null }, unit, NOW)).toBe(true);
  });
  it("ignores closed or expired entries", () => {
    expect(entryMatchesUnit({ ...entry, status: "cancelled" }, unit, NOW)).toBe(false);
    expect(entryMatchesUnit({ ...entry, expires_at: daysAgo(1) }, unit, NOW)).toBe(false);
  });
  it("demand board ranks style x size by people waiting", () => {
    const rows = demandBoard([
      { product_id: "a", size: "10", condition_pref: "any", max_price: 300, source: "swipe", created_at: daysAgo(3) },
      { product_id: "a", size: "10", condition_pref: "new", max_price: 400, source: "product_page", created_at: daysAgo(5) },
      { product_id: "a", size: "10", condition_pref: "any", max_price: null, source: "swipe", created_at: daysAgo(1) },
      { product_id: "b", size: null, condition_pref: "used", max_price: 200, source: "sold_page", created_at: daysAgo(9) },
      { product_id: null, size: "9", condition_pref: "any", max_price: null, source: "search", created_at: daysAgo(2) },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ productId: "a", size: "10", waiting: 3, medianMax: 350, oldest: daysAgo(5) });
    expect(rows[0].sources).toEqual({ swipe: 2, product_page: 1 });
    expect(rows[1]).toMatchObject({ productId: "b", size: null, waiting: 1 });
  });
});
