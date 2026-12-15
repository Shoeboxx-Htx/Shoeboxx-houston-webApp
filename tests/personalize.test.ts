import { describe, it, expect } from "vitest";
import type { ProductWithUnits } from "@/lib/domain/product";
import { forYouScore, rankForYou, newInYourSize, canPersonalize, hasSizeFor } from "@/lib/personalize/rank";
import { sendPattern, nextSendAt, DEFAULT_SEND_HOUR, storeWeekday } from "@/lib/personalize/send-time";
import { effectiveGapDays, planPersonalEmail, type PlanInput } from "@/lib/personalize/plan";
import { tasteProfile } from "@/lib/customers/affinity";

const NOW = new Date("2026-12-14T12:00:00Z"); // Monday 6am Houston
const daysAgo = (d: number) => new Date(+NOW - d * 86_400_000).toISOString();

let n = 0;
function product(o: {
  brand: string;
  model?: string;
  category?: ProductWithUnits["category"];
  units: { size: string; price: number; grade?: "DS" | "VNDS" | "9/10"; age?: number; id?: string }[];
  age?: number;
}): ProductWithUnits {
  const id = `p${++n}`;
  return {
    id,
    created_at: daysAgo(o.age ?? 40),
    brand: o.brand,
    model: o.model ?? "Model",
    colorway: null,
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
    cut: null,
    colors: [],
    materials: [],
    collaborator: null,
    story_tags: [],
    style_tags: [],
    release_year: null,
    taste_source: null,
    units: o.units.map((u, i) => ({
      id: u.id ?? `${id}-u${i}`,
      created_at: daysAgo(u.age ?? o.age ?? 40),
      product_id: id,
      size: u.size,
      condition_grade: u.grade ?? "DS",
      condition_notes: u.grade && u.grade !== "DS" ? "wear" : null,
      unit_photos: [],
      status: "available",
      asking_price: u.price,
    })),
  };
}

describe("For you ranking", () => {
  const jordan = tasteProfile([
    { kind: "view", brand: "Jordan", model: "1 High" },
    { kind: "swipe_like", brand: "Jordan", model: "1 High", price: 250, condition: "new" },
    { kind: "purchase", brand: "Jordan", model: "4", price: 300, condition: "new" },
  ]);

  it("puts their size first, then their brands, without dropping anything", () => {
    const nikeInSize = product({ brand: "Nike", units: [{ size: "10", price: 200 }] });
    const jordanOtherSize = product({ brand: "Jordan", units: [{ size: "12", price: 250 }] });
    const jordanInSize = product({ brand: "Jordan", units: [{ size: "M 10", price: 260 }] });
    const ranked = rankForYou([nikeInSize, jordanOtherSize, jordanInSize], { sizes: ["10"], taste: jordan }, +NOW);
    expect(ranked.map((p) => p.id)).toEqual([jordanInSize.id, nikeInSize.id, jordanOtherSize.id]);
    expect(ranked).toHaveLength(3);
  });

  it("never changes prices", () => {
    const p = product({ brand: "Jordan", units: [{ size: "10", price: 199 }] });
    const before = JSON.stringify(p);
    rankForYou([p], { sizes: ["10"], taste: jordan }, +NOW);
    expect(JSON.stringify(p)).toBe(before);
  });

  it("treats accessories as one-size", () => {
    const bag = product({ brand: "LV", category: "accessories", units: [{ size: "OS", price: 900 }] });
    expect(hasSizeFor(bag, ["10"])).toBe(true);
  });

  it("only personalizes with sizes or a few signals", () => {
    expect(canPersonalize(null)).toBe(false);
    expect(canPersonalize({ sizes: [], taste: tasteProfile([{ kind: "view", brand: "Nike" }]) })).toBe(false);
    expect(canPersonalize({ sizes: ["10"], taste: null })).toBe(true);
  });

  it("fresher pairs score higher, all else equal", () => {
    const old = product({ brand: "Nike", units: [{ size: "10", price: 200 }], age: 25 });
    const fresh = product({ brand: "Nike", units: [{ size: "10", price: 200 }], age: 1 });
    const t = { sizes: ["10"], taste: null };
    expect(forYouScore(fresh, t, +NOW)).toBeGreaterThan(forYouScore(old, t, +NOW));
  });

  it("new in your size = this week, in size", () => {
    const a = product({ brand: "Nike", units: [{ size: "10", price: 200, age: 2 }] });
    const b = product({ brand: "Nike", units: [{ size: "10", price: 200, age: 12 }] });
    const c = product({ brand: "Nike", units: [{ size: "11", price: 200, age: 1 }] });
    expect(newInYourSize([a, b, c], { sizes: ["10"], taste: null }, 7, +NOW).map((p) => p.id)).toEqual([a.id]);
  });
});

describe("send time", () => {
  it("defaults to early evening without enough visits", () => {
    expect(sendPattern([daysAgo(1)])).toEqual({ hour: DEFAULT_SEND_HOUR, weekday: null, learned: false });
  });

  it("learns the usual hour in Houston time and keeps out of quiet hours", () => {
    // 02:30 UTC = 20:30 CST, on five different days.
    const visits = [1, 2, 3, 4, 5].map((d) => new Date(Date.UTC(2026, 11, d, 2, 30)).toISOString());
    expect(sendPattern(visits).hour).toBe(20);
    // 04:30 UTC = 22:30 CST -> clamped to 21.
    const late = [1, 2, 3, 4, 5].map((d) => new Date(Date.UTC(2026, 11, d, 4, 30)).toISOString());
    expect(sendPattern(late).hour).toBe(21);
  });

  it("a fixed hour wins over the pattern", () => {
    const visits = [1, 2, 3, 4, 5].map((d) => new Date(Date.UTC(2026, 11, d, 2, 30)).toISOString());
    expect(sendPattern(visits, { fixedHour: 9 }).hour).toBe(9);
  });

  it("schedules the next occurrence of that hour in store time", () => {
    const at = nextSendAt(18, NOW); // 6am CST -> 6pm CST same day = 00:00Z next day
    expect(at.toISOString()).toBe("2026-12-15T00:00:00.000Z");
    const late = nextSendAt(5, NOW); // 5am already passed -> tomorrow 5am CST
    expect(late.toISOString()).toBe("2026-12-15T11:00:00.000Z");
    expect(storeWeekday(NOW)).toBe(1);
  });
});

describe("personal email plan", () => {
  function base(over: Partial<PlanInput> = {}): PlanInput {
    return {
      now: NOW,
      customer: { id: "c1", alertNewInSize: true, alertPriceDrops: true, preferredSendHour: null },
      taste: { sizes: ["10"], taste: null },
      interestedIn: new Set(),
      catalog: [],
      drops: [],
      history: [],
      ...over,
    };
  }

  it("sends a markdown alert only for liked/hunted pairs in their size still at the new price", () => {
    const viewed = product({ brand: "Jordan", units: [{ size: "10", price: 180, id: "u-drop" }] });
    const notViewed = product({ brand: "Jordan", units: [{ size: "10", price: 150, id: "u-other" }] });
    const plan = planPersonalEmail(
      base({
        catalog: [viewed, notViewed],
        interestedIn: new Set([viewed.id]),
        drops: [
          { unit_id: "u-drop", product_id: viewed.id, old_price: 220, new_price: 180, created_at: daysAgo(0.5) },
          { unit_id: "u-other", product_id: notViewed.id, old_price: 200, new_price: 150, created_at: daysAgo(0.5) },
        ],
      }),
    );
    expect(plan?.kind).toBe("price_drop");
    expect(plan?.items).toHaveLength(1);
    expect(plan?.items[0]).toMatchObject({ price: 180, wasPrice: 220, unitIds: ["u-drop"] });
  });

  it("skips a markdown that was raised again or already emailed", () => {
    const p = product({ brand: "Jordan", units: [{ size: "10", price: 200, id: "u1" }] });
    const drop = { unit_id: "u1", product_id: p.id, old_price: 220, new_price: 180, created_at: daysAgo(0.5) };
    expect(planPersonalEmail(base({ catalog: [p], interestedIn: new Set([p.id]), drops: [drop] }))).toBeNull();
    const p2 = product({ brand: "Jordan", units: [{ size: "10", price: 180, id: "u2" }] });
    const drop2 = { ...drop, unit_id: "u2", product_id: p2.id };
    const history = [{ kind: "price_drop" as const, created_at: daysAgo(20), unit_ids: ["u2"] }];
    expect(planPersonalEmail(base({ catalog: [p2], interestedIn: new Set([p2.id]), drops: [drop2], history }))).toBeNull();
  });

  it("new in your size: something new, respects the gap and the toggle", () => {
    const fresh = product({ brand: "Nike", units: [{ size: "10", price: 200, age: 2 }] });
    const plan = planPersonalEmail(base({ catalog: [fresh] }));
    expect(plan?.kind).toBe("new_in_size");
    expect(planPersonalEmail(base({ catalog: [fresh], history: [{ kind: "new_in_size", created_at: daysAgo(3), unit_ids: [] }] }))).toBeNull();
    expect(planPersonalEmail(base({ catalog: [fresh], customer: { id: "c1", alertNewInSize: false, alertPriceDrops: true, preferredSendHour: null } }))).toBeNull();
    expect(planPersonalEmail(base({ catalog: [] }))).toBeNull();
  });

  it("one automatic email per gap (default 14 days), shared by both kinds", () => {
    const fresh = product({ brand: "Nike", units: [{ size: "10", price: 200, age: 2 }] });
    const recent = [{ kind: "price_drop" as const, created_at: daysAgo(10), unit_ids: [] }];
    expect(planPersonalEmail(base({ catalog: [fresh], history: recent }))).toBeNull();
    const older = [{ kind: "price_drop" as const, created_at: daysAgo(15), unit_ids: [] }];
    expect(planPersonalEmail(base({ catalog: [fresh], history: older }))?.kind).toBe("new_in_size");
    // Owner asked for 30 days: 15 days isn't enough.
    expect(planPersonalEmail(base({ catalog: [fresh], history: older, gapDays: 30 }))).toBeNull();
  });

  it("the gap can't go below a week", () => {
    expect(effectiveGapDays(1)).toBe(7);
    expect(effectiveGapDays(undefined)).toBe(14);
    expect(effectiveGapDays(500)).toBe(90);
    const fresh = product({ brand: "Nike", units: [{ size: "10", price: 200, age: 2 }] });
    const history = [{ kind: "new_in_size" as const, created_at: daysAgo(3), unit_ids: [] }];
    expect(planPersonalEmail(base({ catalog: [fresh], history, gapDays: 1 }))).toBeNull();
  });

  it("no sizes, no email", () => {
    const fresh = product({ brand: "Nike", units: [{ size: "10", price: 200, age: 2 }] });
    expect(planPersonalEmail(base({ catalog: [fresh], taste: { sizes: [], taste: null } }))).toBeNull();
  });
});
