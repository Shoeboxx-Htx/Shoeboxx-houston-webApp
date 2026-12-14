import { describe, expect, it } from "vitest";
import {
  boundSuggestion,
  expectedDaysToSell,
  listingRule,
  markdownRule,
  tradeInRule,
  type PricingSignals,
  type Sale,
} from "@/lib/pricing/rules";

const sale = (price: number, size: string, days: number, used = false): Sale => ({
  price,
  size,
  used,
  daysToSell: days,
  soldAt: "2026-11-01T00:00:00Z",
});

const base: PricingSignals = {
  title: "Jordan 4 Bred",
  brand: "Jordan",
  category: "sneakers",
  size: "10",
  used: false,
  grade: "DS",
  retailPrice: 210,
  marketComp: null,
  costBasis: 220,
  currentPrice: null,
  styleSales: [],
  brandSales: [],
  waitingStyle: 0,
  waitingSize: 0,
  waitingMaxPrices: [],
  swipes: [],
  views14d: 0,
  sameSizeInStock: 0,
};

describe("listingRule", () => {
  it("anchors on the store's own close comps", () => {
    const r = listingRule({ ...base, styleSales: [sale(310, "10", 5), sale(330, "10.5", 7), sale(340, "9.5", 6)] });
    expect(r.suggested).toBeGreaterThanOrEqual(325);
    expect(r.suggested).toBeLessThanOrEqual(345);
    expect(r.confidence).toBe("high");
    expect(r.reason).toMatch(/last 3 sold/);
  });

  it("raises the price when people are waiting for the size", () => {
    const plain = listingRule({ ...base, styleSales: [sale(300, "10", 10), sale(300, "10", 10)] });
    const hot = listingRule({ ...base, styleSales: [sale(300, "10", 10), sale(300, "10", 10)], waitingSize: 5 });
    expect(hot.suggested).toBeGreaterThan(plain.suggested);
    expect(hot.reason).toMatch(/waiting/);
  });

  it("falls back to retail x markup with no history, and never goes under cost + 10%", () => {
    const r = listingRule({ ...base, retailPrice: 100, costBasis: 200 });
    expect(r.suggested).toBeGreaterThanOrEqual(220);
    expect(r.reason).toMatch(/cost floor/);
  });

  it("rounds to $5 and gives a range around the price", () => {
    const r = listingRule({ ...base, marketComp: 333 });
    expect(r.suggested % 5).toBe(0);
    expect(r.low).toBeLessThan(r.suggested);
    expect(r.high).toBeGreaterThan(r.suggested);
  });
});

describe("expectedDaysToSell", () => {
  it("uses style history, then brand, then the default", () => {
    expect(expectedDaysToSell({ ...base, styleSales: [sale(1, "10", 4), sale(1, "10", 6)] })).toBe(5);
    expect(expectedDaysToSell({ ...base, brandSales: [sale(1, "10", 20), sale(1, "10", 30), sale(1, "10", 40)] })).toBe(30);
    expect(expectedDaysToSell(base)).toBe(30);
  });
});

describe("tradeInRule", () => {
  it("max offer = predicted sale − margin − shelf time, credit gets the bonus", () => {
    const q = tradeInRule({ predictedSale: 400, expectedDays: 20, creditBonus: 0.2, targetMargin: 0.25, holdingPerDay: 0.002 });
    // 400 − 100 − 16 = 284 -> floor to 280
    expect(q.maxCash).toBe(280);
    expect(q.credit).toBe(335);
  });
});

describe("markdownRule", () => {
  it("does nothing for pairs within their usual time", () => {
    expect(markdownRule({ currentPrice: 300, costBasis: 200, daysListed: 20, expectedDays: 30 }).stale).toBe(false);
  });
  it("steps down and respects the cost floor", () => {
    const r = markdownRule({ currentPrice: 300, costBasis: 270, daysListed: 90, expectedDays: 30 });
    expect(r.stale).toBe(true);
    expect(r.steps.every((s) => s.price >= 285)).toBe(true);
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i].price).toBeLessThan(r.steps[i - 1].price);
  });
});

describe("boundSuggestion", () => {
  it("keeps AI answers near the formula and above cost", () => {
    expect(boundSuggestion(10_000, 300, null)).toBe(480);
    expect(boundSuggestion(10, 300, null)).toBe(180);
    expect(boundSuggestion(200, 300, 250)).toBe(275);
  });
});
