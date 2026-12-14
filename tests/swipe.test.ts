import { describe, expect, it } from "vitest";
import { baseComebackPrice, cardPrice, weekIndex, PRICE_STEPS } from "@/lib/swipe/pricing";
import { buildDeck, DECK_SIZE, seeded, type DeckStyle } from "@/lib/swipe/deck-rules";
import { swipeReport, type ReportSwipe } from "@/lib/swipe/report";
import { brandConditionGap, priceCurve, styleDemand, SLOW_PASS_MS, type SwipeLike } from "@/lib/swipe/insights";

describe("swipe pricing", () => {
  it("prices from retail when no comeback price is set", () => {
    const p = { retail_price: 200, comeback_price_new: null, comeback_price_used: null };
    expect(baseComebackPrice(p, "new")).toBe(280);
    expect(baseComebackPrice(p, "used")).toBe(195); // 280 * 0.7 = 196 -> 195
  });

  it("uses explicit comeback prices first", () => {
    const p = { retail_price: 200, comeback_price_new: 400, comeback_price_used: 250 };
    expect(baseComebackPrice(p, "new")).toBe(400);
    expect(baseComebackPrice(p, "used")).toBe(250);
  });

  it("returns null when nothing can be priced", () => {
    const p = { retail_price: null, comeback_price_new: null, comeback_price_used: null };
    expect(cardPrice(p, "new")).toBeNull();
  });

  it("is the same for everyone in a week and steps through the price ladder", () => {
    const p = { retail_price: null, comeback_price_new: 300, comeback_price_used: null };
    const seen = new Set<number>();
    for (let w = 0; w < 3; w++) {
      const d = new Date(Date.UTC(2026, 0, 5 + w * 7, 12));
      seen.add(cardPrice(p, "new", d)!);
      // Same week, different day: same price.
      expect(cardPrice(p, "new", new Date(d.getTime() + 86_400_000))).toBe(cardPrice(p, "new", d));
    }
    expect(seen).toEqual(new Set(PRICE_STEPS.map((s) => Math.round((300 * s) / 5) * 5)));
    expect(weekIndex(new Date(Date.UTC(2026, 0, 5)))).toBe(weekIndex(new Date(Date.UTC(2026, 0, 11))));
  });
});

function style(id: string, over: Partial<DeckStyle> = {}): DeckStyle {
  return {
    id,
    category: "sneakers",
    slug: id,
    brand: "Nike",
    model: `Model ${id}`,
    colorway: null,
    status: "live",
    hero_images: [],
    retail_price: 200,
    comeback_price_new: null,
    comeback_price_used: null,
    units: [],
    ...over,
  };
}
const unit = (id: string, size: string, status: string, grade: "DS" | "VNDS" = "DS", price = 250) => ({
  id,
  size,
  condition_grade: grade,
  status,
  asking_price: price,
  unit_photos: [],
});

describe("buildDeck", () => {
  const styles: DeckStyle[] = [
    style("in1", { units: [unit("u1", "10", "available"), unit("u2", "10", "available", "DS", 200)] }),
    style("other-size", { units: [unit("u3", "12", "available")] }),
    style("sold1", { units: [unit("u4", "10", "sold")] }),
    style("sold2", { units: [unit("u5", "9", "sold", "VNDS")] }),
    style("draft", { status: "draft", units: [unit("u6", "10", "available")] }),
    style("seen", { units: [unit("u7", "10", "available")] }),
  ];

  it("shows the cheapest pair in your size, skips drafts and seen styles", () => {
    const deck = buildDeck({ styles, kinds: ["shoes"], sizes: { shoe: ["US 10"], apparel: [] }, seen: new Set(["seen"]), rand: seeded(1) });
    const ids = deck.map((c) => c.productId);
    expect(ids).not.toContain("draft");
    expect(ids).not.toContain("seen");
    const inStock = deck.find((c) => c.productId === "in1")!;
    expect(inStock.kind).toBe("in_stock");
    expect(inStock.unitId).toBe("u2");
    expect(inStock.price).toBe(200);
  });

  it("turns sold-out styles into comeback cards with computed prices, never sold prices", () => {
    const deck = buildDeck({ styles, kinds: ["shoes"], sizes: { shoe: ["10"], apparel: [] }, seen: new Set(), rand: seeded(2) });
    for (const c of deck.filter((c) => c.productId.startsWith("sold"))) {
      expect(["comeback", "condition_pair"]).toContain(c.kind);
      expect(c.unitId).toBeNull();
      expect(c.price === null || c.price % 5 === 0).toBe(true);
    }
    const other = deck.find((c) => c.productId === "other-size")!;
    expect(other.kind).toBe("discovery");
  });

  it("keeps a condition pair together, new then used", () => {
    const many = Array.from({ length: 60 }, (_, i) => style(`s${i}`, { units: [unit(`x${i}`, "10", "sold")] }));
    const deck = buildDeck({ styles: many, kinds: ["shoes"], sizes: { shoe: ["10"], apparel: [] }, seen: new Set(), rand: seeded(7) });
    const pairIdx = deck.findIndex((c) => c.kind === "condition_pair");
    expect(pairIdx).toBeGreaterThanOrEqual(0);
    expect(deck[pairIdx].condition).toBe("new");
    expect(deck[pairIdx + 1].productId).toBe(deck[pairIdx].productId);
    expect(deck[pairIdx + 1].condition).toBe("used");
    expect(deck.length).toBeLessThanOrEqual(DECK_SIZE + 1);
    // Every sold-out style makes it in (nothing held back).
    expect(new Set(deck.map((c) => c.productId)).size).toBe(60);
  });

  it("only shows the categories picked, matched to that category's sizes", () => {
    const mixed: DeckStyle[] = [
      style("shoe", { units: [unit("a", "10", "available")] }),
      style("tee", { category: "apparel", units: [unit("b", "L", "available")] }),
      style("hoodie", { category: "apparel", units: [unit("c", "XL", "available")] }),
      style("cap", { category: "accessories", units: [unit("d", "OS", "available")] }),
    ];
    const clothes = buildDeck({ styles: mixed, kinds: ["clothing"], sizes: { shoe: ["10"], apparel: ["L", "M"] }, seen: new Set(), rand: seeded(4) });
    expect(clothes.map((c) => c.productId).sort()).toEqual(["cap", "hoodie", "tee"]);
    expect(clothes.find((c) => c.productId === "tee")!.kind).toBe("in_stock");
    expect(clothes.find((c) => c.productId === "hoodie")!.kind).toBe("discovery");
    expect(clothes.find((c) => c.productId === "cap")!.kind).toBe("in_stock");

    const shoes = buildDeck({ styles: mixed, kinds: ["shoes"], sizes: { shoe: ["10"], apparel: ["L"] }, seen: new Set(), rand: seeded(4) });
    expect(shoes.map((c) => c.productId)).toEqual(["shoe"]);

    const both = buildDeck({ styles: mixed, kinds: ["shoes", "clothing"], sizes: { shoe: ["10"], apparel: ["L"] }, seen: new Set(), rand: seeded(4) });
    expect(both).toHaveLength(4);
    // A shoe size never matches a clothing pair and vice versa.
    const tee = both.find((c) => c.productId === "tee")!;
    expect(tee.size).toBe("L");
  });

  it("is repeatable with a seed", () => {
    const a = buildDeck({ styles, kinds: ["shoes"], sizes: { shoe: ["10"], apparel: [] }, seen: new Set(), rand: seeded(3) }).map((c) => c.key);
    const b = buildDeck({ styles, kinds: ["shoes"], sizes: { shoe: ["10"], apparel: [] }, seen: new Set(), rand: seeded(3) }).map((c) => c.key);
    expect(a).toEqual(b);
  });
});

describe("swipe insights", () => {
  const r = (over: Partial<SwipeLike>): SwipeLike => ({
    product_id: "p1",
    brand: "Nike",
    size: "10",
    condition: "new",
    shown_price: 300,
    action: "pass",
    dwell_ms: 500,
    ...over,
  });

  it("ranks style demand with hunts weighted and counts slow passes", () => {
    const rows = [
      r({ action: "like" }),
      r({ action: "pass", dwell_ms: SLOW_PASS_MS + 1 }),
      r({ product_id: "p2", action: "hunt", size: "9" }),
      r({ product_id: "p2", action: "hunt", size: "9" }),
    ];
    const d = styleDemand(rows);
    expect(d[0].productId).toBe("p2");
    expect(d[0].topSizes[0]).toEqual({ size: "9", yes: 2 });
    const p1 = d.find((x) => x.productId === "p1")!;
    expect(p1.yesRate).toBe(0.5);
    expect(p1.slowPasses).toBe(1);
  });

  it("builds a price curve by bucket", () => {
    const curve = priceCurve([r({ shown_price: 300, action: "like" }), r({ shown_price: 305 }), r({ shown_price: 380 })]);
    expect(curve).toEqual([
      { price: 300, swipes: 2, yesRate: 0.5 },
      { price: 375, swipes: 1, yesRate: 0 },
    ]);
  });

  it("estimates how much cheaper used must be per brand", () => {
    const gap = brandConditionGap([
      r({ action: "like", shown_price: 400 }),
      r({ action: "like", condition: "used", shown_price: 300 }),
    ]);
    expect(gap[0].impliedDiscount).toBeCloseTo(0.25);
  });
});

describe("swipeReport", () => {
  let t = 0;
  const s = (over: Partial<ReportSwipe>): ReportSwipe => ({
    productId: `p${t}`,
    brand: "Jordan",
    model: "Jordan 1 High",
    colorway: "Black/White",
    category: "sneakers",
    condition: "new",
    price: 300,
    action: "like",
    at: new Date(Date.UTC(2026, 0, 1, 0, 0, t++)).toISOString(),
    ...over,
  });

  it("counts, ranks brands by yes, and writes plain headlines", () => {
    const rows = [
      s({ productId: "a" }),
      s({ productId: "b", price: 320 }),
      s({ productId: "c", action: "hunt", price: 280 }),
      s({ productId: "d", brand: "Nike", model: "Dunk Low", colorway: "University Blue", action: "pass", price: 500 }),
      s({ productId: "e", brand: "Nike", model: "Dunk Low", action: "pass", price: 520 }),
      s({ productId: "f", brand: "Nike", model: "Dunk Low", action: "pass", price: 540 }),
      s({ productId: "g", brand: "Nike", model: "Dunk Low", action: "like", price: 200, colorway: "White/Red" }),
      s({ productId: "h", category: "apparel", brand: "Supreme", model: "Box Logo Hoodie", action: "pass", condition: "used" }),
    ];
    const r = swipeReport(rows);
    expect(r.totals).toMatchObject({ swiped: 8, yes: 4, notify: 1, passed: 4 });
    expect(r.brands[0]).toMatchObject({ brand: "Jordan", yes: 3, seen: 3, pct: 100 });
    expect(r.brands[1]).toMatchObject({ brand: "Nike", yes: 1, seen: 4 });
    expect(r.headlines[0]).toBe("Jordan is your brand: you said yes to 3 of 3.");
    expect(r.price.topYes).toBe(320);
    expect(r.price.passAbove).not.toBeNull();
    expect(r.colors.map((c) => c.color)).toContain("Black");
    expect(r.categories.find((c) => c.label === "Clothing")).toMatchObject({ seen: 1, yes: 0 });
  });

  it("uses the latest swipe when a style was seen twice", () => {
    const r = swipeReport([
      s({ productId: "x", action: "pass", at: "2026-01-01T00:00:00Z" }),
      s({ productId: "x", action: "like", at: "2026-01-02T00:00:00Z" }),
    ]);
    expect(r.totals).toMatchObject({ swiped: 1, yes: 1 });
  });

  it("has a friendly line with no data", () => {
    expect(swipeReport([]).headlines).toEqual(["Swipe a few more and we'll tell you what you're into."]);
  });
});
