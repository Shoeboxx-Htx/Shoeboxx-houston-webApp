import { describe, it, expect } from "vitest";
import type { ProductWithUnits } from "@/lib/domain/product";
import { matches, shopFacets, sortProducts } from "@/lib/shop-filter";
import { parseShopParams, buildShopQuery } from "@/lib/shop-params";

let n = 0;
function product(o: {
  brand: string;
  model: string;
  colorway?: string;
  category?: ProductWithUnits["category"];
  cut?: "low" | "mid" | "high" | null;
  units?: { size: string; price: number; grade?: "DS" | "VNDS" }[];
  age?: number;
}): ProductWithUnits {
  const id = `p${++n}`;
  const created = new Date(Date.UTC(2026, 11, 1) - (o.age ?? 0) * 86_400_000).toISOString();
  return {
    id,
    created_at: created,
    brand: o.brand,
    model: o.model,
    colorway: o.colorway ?? null,
    category: o.category ?? "sneakers",
    style_code: null,
    retail_price: null,
    description: null,
    tags: [],
    slug: `slug-${id}`,
    hero_images: [],
    status: "live",
    featured: false,
    comeback_price_new: null,
    comeback_price_used: null,
    silhouette: null,
    cut: o.cut ?? null,
    colors: [],
    materials: [],
    collaborator: null,
    story_tags: [],
    style_tags: [],
    release_year: null,
    taste_source: o.cut ? "staff" : null,
    units: (o.units ?? [{ size: "10", price: 200 }]).map((u, i) => ({
      id: `${id}-u${i}`,
      created_at: created,
      product_id: id,
      size: u.size,
      condition_grade: u.grade ?? "DS",
      condition_notes: null,
      unit_photos: [],
      status: "available",
      asking_price: u.price,
    })),
  } as ProductWithUnits;
}

const j1 = product({ brand: "Jordan", model: "Air Jordan 1 Retro High OG", colorway: "Chicago Red White Black", age: 1 });
const dunk = product({ brand: "Nike", model: "Dunk Low", colorway: "Black White Panda", age: 2 });
const j1mid = product({ brand: "Jordan", model: "Air Jordan 1 Mid", colorway: "Light Smoke Grey", age: 3 });
const samba = product({ brand: "adidas", model: "Samba OG Suede", colorway: "Brown Gum", age: 4 });
const hoodie = product({ brand: "Essentials", model: "Hoodie", colorway: "Black", category: "apparel", units: [{ size: "L", price: 90 }] });
const all = [j1, dunk, j1mid, samba, hoodie];

describe("shop deeper filters", () => {
  it("filters by high / mid / low top from the name", () => {
    expect(all.filter((p) => matches(p, { cuts: ["high"] }))).toEqual([j1]);
    expect(all.filter((p) => matches(p, { cuts: ["mid"] }))).toEqual([j1mid]);
    expect(all.filter((p) => matches(p, { cuts: ["low", "mid"] }))).toEqual([dunk, j1mid, samba]);
  });

  it("staff-saved height wins over the name", () => {
    const tagged = product({ brand: "Nike", model: "Air Force 1", cut: "mid" });
    expect(matches(tagged, { cuts: ["mid"] })).toBe(true);
  });

  it("filters by model, color family and material", () => {
    expect(all.filter((p) => matches(p, { models: ["Jordan 1"] }))).toEqual([j1, j1mid]);
    expect(all.filter((p) => matches(p, { colors: ["earth"] }))).toEqual([samba]);
    expect(all.filter((p) => matches(p, { materials: ["suede"] }))).toEqual([samba]);
  });

  it("is any-of within a group and all-of across groups", () => {
    expect(all.filter((p) => matches(p, { models: ["Jordan 1", "Dunk"], cuts: ["high", "low"] }))).toEqual([j1, dunk]);
  });

  it("matches sizes however they were typed", () => {
    const p = product({ brand: "Nike", model: "Dunk Low", units: [{ size: "M 10.5", price: 150 }] });
    expect(matches(p, { sizes: ["10.5"] })).toBe(true);
    expect(matches(p, { sizes: ["11"] })).toBe(false);
  });

  it("only offers facet values something in scope has", () => {
    const f = shopFacets(all, {});
    expect(f.cuts).toEqual(["high", "mid", "low"]);
    expect(f.models).toContain("Jordan 1");
    expect(f.models.indexOf("Jordan 1")).toBe(0); // most stocked first
    expect(f.colors).toContain("black");
    const sneakersOnly = shopFacets([dunk], {});
    expect(sneakersOnly.cuts).toEqual(["low"]);
    // A material on just one item is too rare for a checkbox…
    expect(shopFacets(all, {}).materials).not.toContain("suede");
    // …unless it is the one being filtered on.
    expect(shopFacets(all, { materials: ["suede"] }).materials).toContain("suede");
  });

  it("sorts newest first by default", () => {
    expect(sortProducts([samba, j1, dunk], "newest")).toEqual([j1, dunk, samba]);
  });
});

describe("shop URL params", () => {
  it("round-trips the deeper filters", () => {
    const f = parseShopParams({
      category: "sneakers",
      height: "high,mid,bogus",
      model: "Jordan 1",
      color: "Black,earth",
      material: "suede",
    });
    expect(f.cuts).toEqual(["high", "mid"]);
    expect(f.colors).toEqual(["black", "earth"]);
    const q = buildShopQuery(f);
    expect(q).toContain("height=high%2Cmid");
    expect(parseShopParams(Object.fromEntries(new URLSearchParams(q.slice(1))))).toEqual(f);
  });

  it("drops the old for-you sort", () => {
    expect(parseShopParams({ sort: "for-you" }).sort).toBeUndefined();
  });
});
