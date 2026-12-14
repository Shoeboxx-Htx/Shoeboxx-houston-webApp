import type { Category } from "@/lib/constants";
import { tasteProfile, type Signal, type TasteProfile } from "@/lib/customers/affinity";

/**
 * "Your results" after the swipe deck: a plain-English taste report built
 * from one shopper's own swipes. Pure, so it's testable. Uses only prices
 * the shopper was shown (never sold prices).
 */

export interface ReportSwipe {
  productId: string;
  brand: string;
  model: string;
  colorway: string | null;
  category: Category;
  condition: "new" | "used";
  price: number | null;
  action: "pass" | "like" | "hunt";
  at: string;
}

export interface BrandLine {
  brand: string;
  seen: number;
  yes: number;
  /** 0–100 relative to the top brand by yes count, for bars. */
  pct: number;
}

export interface TasteReport {
  taste: TasteProfile;
  totals: { swiped: number; yes: number; notify: number; passed: number; yesRate: number };
  /** Share of yeses by kind, only kinds they saw. */
  categories: { label: string; seen: number; yes: number }[];
  brands: BrandLine[];
  models: string[];
  colors: { color: string; yes: number }[];
  price: {
    /** Middle half of the prices they said yes to. */
    band: { low: number; high: number } | null;
    /** Highest price they said yes to. */
    topYes: number | null;
    /** Above this they mostly passed (null without enough data). */
    passAbove: number | null;
  };
  condition: {
    newSeen: number;
    newYes: number;
    usedSeen: number;
    usedYes: number;
    stance: TasteProfile["usedStance"];
  };
  /** Short plain sentences, most telling first. */
  headlines: string[];
}

const COLORS = [
  "black", "white", "grey", "gray", "red", "blue", "navy", "green", "olive", "yellow", "orange",
  "pink", "purple", "brown", "tan", "cream", "sail", "beige", "gold", "silver", "university blue",
] as const;

const CATEGORY_WORD: Record<Category, string> = { sneakers: "Shoes", apparel: "Clothing", accessories: "Accessories" };

const isYes = (s: ReportSwipe) => s.action !== "pass";
const round10 = (n: number) => Math.round(n / 10) * 10;

function colorsOf(colorway: string | null): string[] {
  if (!colorway) return [];
  const c = colorway.toLowerCase();
  const found = new Set<string>();
  for (const name of COLORS) {
    if (new RegExp(`\\b${name}\\b`).test(c)) found.add(name === "gray" ? "grey" : name);
  }
  if (found.has("university blue")) found.delete("blue");
  return [...found];
}

const titleCase = (s: string) => s.replace(/\b\w/g, (m) => m.toUpperCase());

/** Latest swipe per style wins (they may have seen it twice). */
function latestPerStyle(rows: ReportSwipe[]): ReportSwipe[] {
  const by = new Map<string, ReportSwipe>();
  for (const r of rows) {
    const prev = by.get(r.productId);
    if (!prev || prev.at < r.at) by.set(r.productId, r);
  }
  return [...by.values()];
}

export function swipeReport(all: ReportSwipe[]): TasteReport {
  const rows = latestPerStyle(all);
  const signals: Signal[] = rows.map((r) => ({
    kind: r.action === "like" ? "swipe_like" : r.action === "hunt" ? "swipe_hunt" : "swipe_pass",
    brand: r.brand,
    model: r.model,
    price: r.price,
    condition: r.condition,
  }));
  const taste = tasteProfile(signals);

  const yes = rows.filter(isYes);
  const totals = {
    swiped: rows.length,
    yes: yes.length,
    notify: rows.filter((r) => r.action === "hunt").length,
    passed: rows.length - yes.length,
    yesRate: rows.length ? yes.length / rows.length : 0,
  };

  const catMap = new Map<string, { seen: number; yes: number }>();
  for (const r of rows) {
    const label = CATEGORY_WORD[r.category];
    const c = catMap.get(label) ?? { seen: 0, yes: 0 };
    c.seen++;
    if (isYes(r)) c.yes++;
    catMap.set(label, c);
  }
  const categories = [...catMap.entries()].map(([label, v]) => ({ label, ...v })).sort((a, b) => b.yes - a.yes);

  const brandMap = new Map<string, { seen: number; yes: number }>();
  for (const r of rows) {
    const b = brandMap.get(r.brand) ?? { seen: 0, yes: 0 };
    b.seen++;
    if (isYes(r)) b.yes++;
    brandMap.set(r.brand, b);
  }
  const brandList = [...brandMap.entries()]
    .filter(([, v]) => v.yes > 0)
    .sort((a, b) => b[1].yes - a[1].yes || b[1].yes / b[1].seen - a[1].yes / a[1].seen);
  const topYes = brandList[0]?.[1].yes ?? 1;
  const brands = brandList.slice(0, 6).map(([brand, v]) => ({ brand, ...v, pct: Math.round((v.yes / topYes) * 100) }));

  const colorMap = new Map<string, number>();
  for (const r of yes) for (const c of colorsOf(r.colorway)) colorMap.set(c, (colorMap.get(c) ?? 0) + 1);
  const colors = [...colorMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([color, n]) => ({ color: titleCase(color), yes: n }));

  const yesPrices = yes.map((r) => r.price).filter((p): p is number => p != null && p > 0);
  const passPrices = rows
    .filter((r) => !isYes(r))
    .map((r) => r.price)
    .filter((p): p is number => p != null && p > 0);
  const top = yesPrices.length ? Math.max(...yesPrices) : null;
  // "Mostly passed above $X": the lowest price where passes outnumber yeses
  // from there up, given at least 3 priced passes.
  let passAbove: number | null = null;
  if (passPrices.length >= 3 && yesPrices.length >= 2) {
    const candidates = [...new Set([...yesPrices, ...passPrices])].sort((a, b) => a - b);
    for (const p of candidates) {
      const y = yesPrices.filter((v) => v > p).length;
      const n = passPrices.filter((v) => v > p).length;
      if (n >= 2 && n > y * 2) {
        passAbove = round10(p);
        break;
      }
    }
  }

  const cond = {
    newSeen: rows.filter((r) => r.condition === "new").length,
    newYes: yes.filter((r) => r.condition === "new").length,
    usedSeen: rows.filter((r) => r.condition === "used").length,
    usedYes: yes.filter((r) => r.condition === "used").length,
    stance: taste.usedStance,
  };

  const headlines: string[] = [];
  if (brands[0]) {
    headlines.push(
      brands[1] && brands[1].yes >= brands[0].yes * 0.7
        ? `You're into ${brands[0].brand} and ${brands[1].brand} the most.`
        : `${brands[0].brand} is your brand: you said yes to ${brands[0].yes} of ${brands[0].seen}.`,
    );
  }
  if (taste.models[0]) headlines.push(`Your favorite model so far: ${taste.models[0].label}.`);
  if (taste.priceBand) {
    headlines.push(
      taste.priceBand.low === taste.priceBand.high
        ? `You said yes most around $${taste.priceBand.low}.`
        : `You said yes most between $${taste.priceBand.low} and $${taste.priceBand.high}.`,
    );
  }
  if (passAbove != null) headlines.push(`Above about $${passAbove} you mostly passed.`);
  if (cond.stance === "new_only") headlines.push("You want them new. Used pairs mostly got a pass.");
  if (cond.stance === "used_ok") headlines.push("Clean used pairs are fine with you at the right price.");
  if (cond.stance === "prefers_used") headlines.push("You like a good used deal more than paying for new.");
  if (colors[0]) headlines.push(`Colors you keep picking: ${colors.map((c) => c.color).join(", ")}.`);
  if (categories.length > 1) {
    const [a, b] = categories;
    if (a.yes > b.yes * 1.5) headlines.push(`${a.label} got most of your yeses (${a.yes} vs ${b.yes} for ${b.label.toLowerCase()}).`);
  }
  if (!headlines.length) headlines.push("Swipe a few more and we'll tell you what you're into.");

  return {
    taste,
    totals,
    categories,
    brands,
    models: taste.models.slice(0, 5).map((m) => m.label),
    colors,
    price: { band: taste.priceBand, topYes: top, passAbove },
    condition: cond,
    headlines,
  };
}
