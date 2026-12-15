import { describe, expect, it } from "vitest";
import { inferAttributes, styleAttributes, type AttributeSource } from "@/lib/taste/attributes";
import { brandCheck, fitTaste, priceToYes, tasteProbability, type TasteObservation } from "@/lib/taste/model";

function src(brand: string, model: string, colorway: string | null, over: Partial<AttributeSource> = {}): AttributeSource {
  return { brand, model, colorway, category: "sneakers", ...over };
}

describe("taste attributes", () => {
  it("reads silhouette, cut, colors, materials and era from the name", () => {
    const a = inferAttributes(src("Jordan", "Air Jordan 1 Retro High OG", "Mocha Suede"));
    expect(a.silhouette).toBe("Jordan 1");
    expect(a.cut).toBe("high");
    expect(a.colors).toContain("earth");
    expect(a.palette).toContain("earth tones");
    expect(a.materials).toContain("suede");
    expect(a.era).toBe("'80s");
    expect(a.story).toContain("OG colorway");
  });

  it("finds collabs and the story behind them", () => {
    const a = inferAttributes(src("Nike", "Travis Scott x Air Jordan 1 Low", "Reverse Mocha"));
    expect(a.collaborator).toBe("Travis Scott");
    expect(a.story).toEqual(expect.arrayContaining(["collab", "remix colorway"]));
    const b = inferAttributes(src("Nike", "Dunk Low x Stranger Things", "Houston Astros"));
    expect(b.story).toEqual(expect.arrayContaining(["Houston"]));
  });

  it("lets staff tags win, and a blank staff collab means none", () => {
    const a = styleAttributes(
      src("Nike", "Dunk Low Union", "Black", { taste_source: "staff", materials: ["leather"], collaborator: null }),
    );
    expect(a.materials).toEqual(["leather"]);
    expect(a.collaborator).toBeNull();
    expect(a.story).not.toContain("collab");
  });

  it("knows apparel shapes", () => {
    const a = inferAttributes(src("Essentials", "Fear of God Hoodie", "Oatmeal", { category: "apparel" }));
    expect(a.silhouette).toBe("Hoodie");
    expect(a.cut).toBeNull();
    expect(a.collaborator).toBe("Fear of God");
  });
});

function ob(brand: string, model: string, colorway: string, outcome: "yes" | "no", price = 200, i = 0): TasteObservation {
  const s = src(brand, model, colorway);
  return {
    productId: `${brand}-${model}-${colorway}-${i}`,
    brand,
    category: "sneakers",
    attrs: styleAttributes(s),
    price,
    retail: 150,
    condition: "new",
    outcome,
    weight: 1,
    source: "swipe",
  };
}

describe("taste model", () => {
  // 9 of 12 Jordans were a yes, but every yes was suede, across brands too.
  const obs: TasteObservation[] = [];
  for (let i = 0; i < 9; i++) obs.push(ob("Jordan", `Air Jordan ${[1, 3, 4][i % 3]} Retro`, "Tan Suede", "yes", 200, i));
  for (let i = 0; i < 3; i++) obs.push(ob("Jordan", `Air Jordan ${[1, 3, 4][i % 3]} Retro`, "Black Leather", "no", 200, i));
  for (let i = 0; i < 5; i++) obs.push(ob(["Nike", "adidas", "New Balance"][i % 3], ["Dunk Low", "Samba", "550"][i % 3], "Wheat Suede", "yes", 180, i));
  obs.push(ob("adidas", "Gazelle", "Navy Suede", "no", 400, 1));
  for (let i = 0; i < 8; i++) obs.push(ob(["Nike", "adidas", "New Balance"][i % 3], ["Dunk Low", "Samba", "550"][i % 3], "White Leather", "no", 180, i + 10));

  const model = fitTaste(obs);

  it("credits the material, not the brand", () => {
    const suede = model.effects.find((e) => e.feature === "material:suede")!;
    const jordan = model.effects.find((e) => e.feature === "brand:Jordan")!;
    expect(suede.coef).toBeGreaterThan(jordan.coef);
    expect(suede.yesBrands).toBeGreaterThanOrEqual(3);
    expect(["materials", "colors"]).toContain(model.drivers[0].group);
  });

  it("flags the brand as a stand-in", () => {
    const c = brandCheck(model, obs)!;
    expect(c.brand).toBe("Jordan");
    expect(c.isStandIn).toBe(true);
    expect(c.explainedBy.map((e) => e.feature)).toEqual(expect.arrayContaining(["material:suede"]));
  });

  it("predicts a suede pair from a new brand over a leather Jordan", () => {
    const suedeVans = { brand: "Vans", category: "sneakers" as const, attrs: styleAttributes(src("Vans", "Old Skool", "Brown Suede")), price: 120, retail: 100, condition: "new" as const };
    const leatherJordan = { brand: "Jordan", category: "sneakers" as const, attrs: styleAttributes(src("Jordan", "Air Jordan 11 Retro", "White Leather")), price: 200, retail: 150, condition: "new" as const };
    expect(tasteProbability(model, suedeVans)).toBeGreaterThan(tasteProbability(model, leatherJordan));
  });

  it("handles no data", () => {
    const m = fitTaste([]);
    expect(m.confidence).toBe("none");
    expect(m.drivers).toEqual([]);
  });

  it("finds the price that flips a price-sensitive shopper", () => {
    const pricey: TasteObservation[] = [];
    for (let i = 0; i < 12; i++) pricey.push(ob("Nike", "Dunk Low", "Black", "yes", 120 + i * 5, i));
    for (let i = 0; i < 12; i++) pricey.push(ob("Nike", "Dunk Low", "Black", "no", 320 + i * 10, i + 20));
    const m = fitTaste(pricey);
    expect(m.priceCoef).toBeLessThan(0);
    const p = priceToYes(m, { brand: "Nike", category: "sneakers", attrs: styleAttributes(src("Nike", "Dunk Low", "Black")), price: 350, retail: 110, condition: "new" })!;
    expect(p).toBeGreaterThan(150);
    expect(p).toBeLessThan(330);
  });
});

import { shopperInsights, tasteIdentity } from "@/lib/taste/insights";
import { playbook } from "@/lib/taste/playbook";
import { rankPicks } from "@/lib/taste/picks";
import { buildObservations, type TasteProduct } from "@/lib/taste/observations";
import { attributeDemand } from "@/lib/taste/demand";
import { buildDeck, seeded, type DeckStyle } from "@/lib/swipe/deck-rules";

function product(id: string, brand: string, model: string, colorway: string, over: Partial<TasteProduct> = {}): TasteProduct {
  return { id, slug: id, brand, model, colorway, category: "sneakers", retail_price: 150, hero_images: [], status: "live", ...over };
}

describe("what the shopper sees", () => {
  // Jordan-heavy on paper, suede in reality.
  const products = new Map<string, TasteProduct>();
  const swipes: { product_id: string; action: "pass" | "like" | "hunt"; shown_price: number; condition: "new" | "used"; dwell_ms: number; created_at: string }[] = [];
  let n = 0;
  const add = (brand: string, model: string, colorway: string, action: "pass" | "like" | "hunt", dwell = 1500) => {
    const id = `p${n++}`;
    products.set(id, product(id, brand, model, colorway));
    swipes.push({ product_id: id, action, shown_price: 200, condition: "new", dwell_ms: dwell, created_at: new Date(2026, 0, 1, 0, n).toISOString() });
  };
  for (let i = 0; i < 9; i++) add("Jordan", `Air Jordan ${[1, 3, 4][i % 3]} Retro`, "Tan Suede", "like");
  for (let i = 0; i < 3; i++) add("Jordan", `Air Jordan ${[1, 3, 4][i % 3]} Retro`, "Black Leather", "pass", 400);
  for (let i = 0; i < 5; i++) add(["Nike", "adidas", "New Balance"][i % 3], ["Dunk Low", "Samba", "550"][i % 3], "Wheat Suede", "like");
  for (let i = 0; i < 8; i++) add(["Nike", "adidas", "New Balance"][i % 3], ["Dunk Low", "Samba", "550"][i % 3], "White Patent Leather", "pass", 400);

  const obs = buildObservations({ products, swipes });
  const model = fitTaste(obs);

  it("leads with the real reason, not the brand, and keeps it short", () => {
    const ins = shopperInsights(model, obs);
    expect(ins.length).toBeGreaterThan(0);
    expect(ins.length).toBeLessThanOrEqual(2);
    expect(ins[0].title).toBe("Maybe it's not just the Jordan logo");
    expect(ins[0].body).toContain("suede");
    // Nothing that reads like a price ceiling or a pass count.
    for (const i of ins) expect(`${i.title} ${i.body}`).not.toMatch(/\$|passed|pass on/i);
    expect(tasteIdentity(model).title).not.toBe("Still figuring it out");
  });

  it("gives staff the full read", () => {
    const b = playbook(model, obs);
    expect(b.brand?.isStandIn).toBe(true);
    expect(b.likes.map((e) => e.feature)).toContain("material:suede");
    expect(b.dislikes.length).toBeGreaterThan(0);
    expect(b.pitch.join(" ")).toMatch(/Don't sell them on Jordan/);
    expect(b.archetypes.length).toBeGreaterThan(0);
  });

  it("ranks in-stock suede over in-stock patent, in their size only", () => {
    const stock = new Map<string, TasteProduct>([
      ["s1", product("s1", "Vans", "Old Skool", "Brown Suede")],
      ["s2", product("s2", "Nike", "Air Force 1 Low", "White Patent Leather")],
      ["s3", product("s3", "Asics", "Gel-Lyte III", "Sand Suede")],
    ]);
    const units = [
      { id: "u1", product_id: "s1", size: "10", condition_grade: "DS" as const, asking_price: 120, unit_photos: [] },
      { id: "u2", product_id: "s2", size: "10", condition_grade: "DS" as const, asking_price: 120, unit_photos: [] },
      { id: "u3", product_id: "s3", size: "12", condition_grade: "DS" as const, asking_price: 120, unit_photos: [] },
    ];
    const picks = rankPicks({ model, products: stock, units, shoeSizes: ["10"], apparelSizes: [] });
    expect(picks.map((p) => p.productId)).toEqual(["s1", "s2"]);
    expect(picks[0].reasons.map((r) => r.feature)).toContain("material:suede");
  });

  it("shows store-wide attribute demand", () => {
    const rows = swipes.map((s, i) => ({ product_id: s.product_id, action: s.action, who: `w${i % 4}` }));
    const d = attributeDemand(rows, products, 5);
    const suede = d.find((x) => x.feature === "material:suede")!;
    const patent = d.find((x) => x.feature === "material:patent leather")!;
    expect(suede.lift).toBeGreaterThan(1);
    expect(patent.lift).toBeLessThan(1);
  });
});

describe("taste-ordered deck", () => {
  it("puts better matches earlier when a score is given", () => {
    const styles: DeckStyle[] = Array.from({ length: 40 }, (_, i) => ({
      id: `d${i}`,
      category: "sneakers",
      slug: `d${i}`,
      brand: "Nike",
      model: `Model ${i}`,
      colorway: null,
      status: "archived",
      hero_images: [],
      retail_price: 200,
      comeback_price_new: null,
      comeback_price_used: null,
      units: [{ id: `u${i}`, size: "10", condition_grade: "DS", status: "sold", asking_price: null, unit_photos: [] }],
    }));
    const good = new Set(styles.slice(0, 10).map((s) => s.id));
    const deck = buildDeck({ styles, kinds: ["shoes"], sizes: { shoe: ["10"], apparel: [] }, seen: new Set(), rand: seeded(3), size: 40, score: (s) => (good.has(s.id) ? 1 : 0) });
    const firstTen = deck.slice(0, 10).filter((c) => good.has(c.productId)).length;
    expect(firstTen).toBeGreaterThanOrEqual(7);
  });
});

describe("shopper copy never states a conclusion", () => {
  it("hedges every insight", () => {
    const products = new Map<string, TasteProduct>();
    const swipes: { product_id: string; action: "pass" | "like"; shown_price: number; condition: "new"; dwell_ms: number; created_at: string }[] = [];
    for (let i = 0; i < 24; i++) {
      const suede = i % 2 === 0;
      const id = `h${i}`;
      products.set(id, product(id, ["Nike", "adidas", "Vans", "Asics"][i % 4], ["Dunk Low", "Samba", "Old Skool", "Gel-Lyte III"][i % 4], suede ? "Brown Suede" : "Volt Mesh"));
      swipes.push({ product_id: id, action: suede ? "like" : "pass", shown_price: 150, condition: "new", dwell_ms: 1500, created_at: new Date(2026, 0, 2, 0, i).toISOString() });
    }
    const obs = buildObservations({ products, swipes });
    const ins = shopperInsights(fitTaste(obs), obs);
    expect(ins.length).toBeGreaterThan(0);
    for (const i of ins) expect(i.title).toMatch(/seem|might|maybe|keeps coming up/i);
  });
});
