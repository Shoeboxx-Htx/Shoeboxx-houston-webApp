import { describe, it, expect } from "vitest";
import type { ProductWithUnits } from "@/lib/domain/product";
import { matches, shopFacets } from "@/lib/shop-filter";
import { activeFilterCount, buildShopQuery, parseShopParams } from "@/lib/shop-params";
import { DEFAULT_HOME_LAYOUT, normalizeHomeLayout, BUILT_IN_SECTIONS, homeLayoutSchema } from "@/lib/home-layout";
import { heroProduct, rowHref, rowProducts, staffPicks } from "@/lib/home-content";
import { STORY_TARGET_RE, storyLandingUrl } from "@/lib/stories/codes";
import { buildCaption } from "@/lib/stories/caption";

const NOW = Date.UTC(2026, 11, 15);
let n = 0;
function product(o: {
  brand: string;
  model: string;
  collaborator?: string | null;
  retail?: number | null;
  featured?: boolean;
  photo?: boolean;
  age?: number;
  units?: { size?: string; price: number; grade?: "DS" | "VNDS" | "9/10" | "8/10" }[];
}): ProductWithUnits {
  const id = `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const created = new Date(NOW - (o.age ?? 0) * 86_400_000).toISOString();
  return {
    id,
    created_at: created,
    brand: o.brand,
    model: o.model,
    colorway: null,
    category: "sneakers",
    style_code: null,
    retail_price: o.retail ?? null,
    description: null,
    tags: [],
    slug: `slug-${n}`,
    hero_images: o.photo === false ? [] : [`products/${n}.jpg`],
    status: "live",
    featured: o.featured ?? false,
    comeback_price_new: null,
    comeback_price_used: null,
    silhouette: null,
    cut: null,
    colors: [],
    materials: [],
    collaborator: o.collaborator ?? null,
    story_tags: [],
    style_tags: [],
    release_year: null,
    taste_source: o.collaborator ? "staff" : null,
    units: (o.units ?? [{ price: 200 }]).map((u, i) => ({
      id: `${id}-u${i}`,
      created_at: created,
      product_id: id,
      size: u.size ?? "10",
      condition_grade: u.grade ?? "DS",
      condition_notes: null,
      unit_photos: [],
      status: "available",
      asking_price: u.price,
    })),
  } as ProductWithUnits;
}

const fresh = product({ brand: "Nike", model: "Dunk Low", age: 3, retail: 120, units: [{ price: 110 }] });
const old = product({ brand: "Jordan", model: "Air Jordan 4", age: 40, retail: 210, units: [{ price: 350, grade: "VNDS" }] });
const collab = product({
  brand: "Nike",
  model: "Air Force 1",
  collaborator: "Travis Scott",
  age: 20,
  featured: true,
  units: [{ price: 500, grade: "9/10" }, { price: 90, grade: "DS" }],
});
const all = [fresh, old, collab];

describe("new shop filters", () => {
  it("just in = added in the last two weeks", () => {
    expect(all.filter((p) => matches(p, { justIn: true }, NOW))).toEqual([fresh]);
  });

  it("below retail needs a retail price and a pair under it", () => {
    expect(all.filter((p) => matches(p, { belowRetail: true }, NOW))).toEqual([fresh]);
  });

  it("condition grades match per pair, together with size and price", () => {
    expect(all.filter((p) => matches(p, { grades: ["VNDS"] }))).toEqual([old]);
    expect(matches(collab, { grades: ["9/10"], maxPrice: 100 })).toBe(false); // the 9/10 pair is $500
    expect(matches(collab, { grades: ["DS"], maxPrice: 100 })).toBe(true);
  });

  it("filters by collab", () => {
    expect(all.filter((p) => matches(p, { collabs: ["Travis Scott"] }))).toEqual([collab]);
  });

  it("facets count only what is in scope", () => {
    const f = shopFacets(all, {}, NOW);
    expect(f.justIn).toBe(1);
    expect(f.belowRetail).toBe(1);
    expect(f.grades).toEqual(["DS", "VNDS", "9/10"]);
    expect(f.collabs).toEqual(["Travis Scott"]);
  });

  it("old condition=ds|used links still work", () => {
    expect(parseShopParams({ condition: "ds" }).grades).toEqual(["DS"]);
    expect(parseShopParams({ condition: "used" }).grades).toEqual(["VNDS", "9/10", "8/10"]);
    expect(parseShopParams({ grade: "9/10,bogus,DS" }).grades).toEqual(["DS", "9/10"]);
  });

  it("round-trips through the address bar and counts what's on", () => {
    const f = parseShopParams({ grade: "DS", collab: "Travis Scott", style: "runner", deal: "below-retail", new: "1" });
    expect(parseShopParams(Object.fromEntries(new URLSearchParams(buildShopQuery(f).slice(1))))).toEqual(f);
    expect(activeFilterCount(f)).toBe(5);
  });
});

describe("home page layout", () => {
  it("defaults list every built-in section once, all on", () => {
    expect(DEFAULT_HOME_LAYOUT.sections.map((s) => s.id)).toEqual([...BUILT_IN_SECTIONS]);
    expect(DEFAULT_HOME_LAYOUT.sections.every((s) => s.on)).toBe(true);
    expect(DEFAULT_HOME_LAYOUT.personalize).toBe("sizes");
  });

  it("repairs a stored layout: unknown and duplicate ids out, missing built-ins and rows back in", () => {
    const l = normalizeHomeLayout({
      sections: [
        { id: "staff_picks", on: false },
        { id: "nope", on: true },
        { id: "staff_picks", on: true },
      ],
      rows: [{ id: "row_abcd1234", title: "Holiday", source: "filter", filter: "?brand=Nike" }],
    });
    const ids = l.sections.map((s) => s.id);
    expect(ids.filter((i) => i === "staff_picks")).toHaveLength(1);
    expect(l.sections.find((s) => s.id === "staff_picks")?.on).toBe(false);
    expect(ids).not.toContain("nope");
    expect(ids).toContain("row_abcd1234");
    for (const b of BUILT_IN_SECTIONS) expect(ids).toContain(b);
  });

  it("falls back to defaults on garbage", () => {
    expect(normalizeHomeLayout("nonsense")).toEqual(DEFAULT_HOME_LAYOUT);
    expect(normalizeHomeLayout(null)).toEqual(DEFAULT_HOME_LAYOUT);
  });

  it("only allows buttons that stay on this site", () => {
    const bad = homeLayoutSchema.safeParse({ hero: { primary: { label: "x", href: "//evil.example" } } });
    expect(bad.success).toBe(false);
    const bad2 = homeLayoutSchema.safeParse({ hero: { primary: { label: "x", href: "https://evil.example" } } });
    expect(bad2.success).toBe(false);
  });

  it("picked rows keep the shop's order and drop sold-out pairs", () => {
    const row = { id: "row_aaaa1111", title: "Mine", source: "picked" as const, productIds: [old.id, "gone", fresh.id], filter: "" };
    expect(rowProducts(all, row)).toEqual([old, fresh]);
    expect(rowHref(row)).toBeUndefined();
  });

  it("filter rows fill themselves and link to the shop", () => {
    const row = { id: "row_bbbb2222", title: "Nike", source: "filter" as const, productIds: [], filter: "?brand=Nike" };
    expect(rowProducts(all, row)).toEqual([fresh, collab]);
    expect(rowHref(row)).toBe("/shop?brand=Nike");
  });

  it("hero: the chosen pair if still for sale, else the newest staff pick", () => {
    const hero = { ...DEFAULT_HOME_LAYOUT.hero, mode: "product" as const, productId: old.id };
    expect(heroProduct(all, hero)).toBe(old);
    expect(heroProduct([fresh, collab], hero)).toBe(collab); // old sold out
    expect(heroProduct(all, { ...hero, mode: "logo" })).toBeNull();
    expect(staffPicks(all)).toEqual([collab]);
  });
});

describe("social links", () => {
  it("never leave the site", () => {
    const site = "https://shop.example";
    expect(storyLandingUrl(site, "//evil.example/x", "abcde")).toMatch(/^https:\/\/shop\.example\/\?/);
    expect(storyLandingUrl(site, "/shop?brand=Nike", "abcde")).toMatch(/^https:\/\/shop\.example\/shop\?brand=Nike&utm_source/);
    expect(STORY_TARGET_RE.test("//evil.example")).toBe(false);
    expect(STORY_TARGET_RE.test("/shop?brand=Nike,Jordan")).toBe(true);
  });

  it("captions a plain link post", () => {
    const text = buildCaption(
      { pairs: [], headline: "Holiday sale", shortUrl: "shop.example/s/abcde", shopName: "Shop", city: "Houston, TX" },
      "instagram",
    );
    expect(text).toContain("Holiday sale");
    expect(text).toContain("shop.example/s/abcde");
  });
});
