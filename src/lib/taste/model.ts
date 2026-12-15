import type { Category } from "@/lib/constants";
import type { StyleAttributes } from "@/lib/taste/attributes";

/**
 * Per-shopper taste model: WHY they say yes, not just which brand.
 *
 * A small weighted logistic regression over style attributes (brand,
 * silhouette, cut, colors, palette, materials, collab, story, aesthetic,
 * design era, hype level, condition, category) plus price. Because every
 * attribute competes in one model, "9 of 12 Jordans" gets credited to what
 * actually explains it: if they also said yes to suede Dunks and suede
 * Sambas and passed on leather Jordans, the weight lands on suede, not on
 * Jordan. Strong L2 shrinkage keeps a few swipes from looking like a trend.
 *
 * Pure and deterministic, so it's testable and cheap (a few ms per shopper).
 */

export type Outcome = "yes" | "no";

export interface TasteObservation {
  productId: string;
  brand: string;
  category: Category;
  attrs: StyleAttributes;
  /** Price they saw or paid. */
  price: number | null;
  retail: number | null;
  condition: "new" | "used" | null;
  outcome: Outcome;
  /** How much this observation counts (swipe 1, notify 1.5, purchase 3, view 0.25…). */
  weight: number;
  source: "swipe" | "notify" | "purchase" | "checkout" | "hunt" | "size" | "view";
  dwellMs?: number | null;
  at?: string;
}

/** Groups of attributes, as shown to staff ("what drives them"). */
export const DRIVER_GROUPS = {
  colors: "Colors",
  materials: "Materials",
  shape: "Shape & silhouette",
  story: "Collab & story",
  brand: "Brand",
  era: "Design era",
  hype: "Hype level",
  price: "Price",
  condition: "New vs used",
  category: "Shoes vs clothing",
} as const;
export type DriverGroup = keyof typeof DRIVER_GROUPS;

/** Feature prefix -> group. */
const DIM_GROUP: Record<string, DriverGroup> = {
  color: "colors",
  palette: "colors",
  material: "materials",
  silhouette: "shape",
  cut: "shape",
  style: "shape",
  collab: "story",
  story: "story",
  brand: "brand",
  era: "era",
  hype: "hype",
  condition: "condition",
  category: "category",
};

export const DIM_LABEL: Record<string, string> = {
  color: "Color",
  palette: "Palette",
  material: "Material",
  silhouette: "Silhouette",
  cut: "Cut",
  style: "Aesthetic",
  collab: "Collab",
  story: "Story",
  brand: "Brand",
  era: "Design era",
  hype: "Hype",
  condition: "Condition",
  category: "Category",
};

const CATEGORY_WORD: Record<Category, string> = { sneakers: "shoes", apparel: "clothing", accessories: "accessories" };

/** Hype from what they'd pay vs retail. */
export function hypeLevel(price: number | null, retail: number | null): string | null {
  if (!price || !retail || retail <= 0) return null;
  const r = price / retail;
  if (r >= 1.8) return "big resale premium";
  if (r >= 1.25) return "some resale premium";
  return "near retail";
}

export function featuresOf(o: Pick<TasteObservation, "brand" | "category" | "attrs" | "price" | "retail" | "condition">): string[] {
  const a = o.attrs;
  const f: string[] = [`brand:${o.brand}`, `category:${CATEGORY_WORD[o.category]}`];
  if (a.silhouette) f.push(`silhouette:${a.silhouette}`);
  if (a.cut) f.push(`cut:${a.cut}-top`);
  for (const c of a.colors) f.push(`color:${c}`);
  for (const p of a.palette) f.push(`palette:${p}`);
  for (const m of a.materials) f.push(`material:${m}`);
  if (a.collaborator) f.push(`collab:${a.collaborator}`);
  for (const s of a.story) f.push(`story:${s}`);
  for (const s of a.style) f.push(`style:${s}`);
  if (a.era) f.push(`era:${a.era}`);
  const hype = hypeLevel(o.price, o.retail);
  if (hype) f.push(`hype:${hype}`);
  if (o.condition) f.push(`condition:${o.condition}`);
  return [...new Set(f)];
}

export const dimOf = (feature: string) => feature.slice(0, feature.indexOf(":"));
export const valueOf = (feature: string) => feature.slice(feature.indexOf(":") + 1);

export interface FeatureEffect {
  feature: string;
  dim: string;
  value: string;
  group: DriverGroup;
  /** Model weight: > 0 pulls toward yes, < 0 toward pass, after accounting for everything else. */
  coef: number;
  /** Times they saw it (swipes + other signals). */
  seen: number;
  yes: number;
  /** Raw yes rate on it vs their overall yes rate (1 = no different). */
  lift: number;
  /** Distinct brands among their yeses on it (cross-brand = not just the brand). */
  yesBrands: number;
}

export interface DriverImportance {
  group: DriverGroup;
  label: string;
  /** Share of how much this group moves their yes/no, 0–100 (all groups sum to ~100). */
  share: number;
}

export interface TasteModel {
  /** Observations used (yes + no). */
  n: number;
  yesRate: number;
  confidence: "none" | "low" | "medium" | "high";
  intercept: number;
  weights: Map<string, number>;
  /** Price effect per doubling of price (log scale); < 0 = price-sensitive. */
  priceCoef: number;
  priceMean: number;
  priceSd: number;
  effects: FeatureEffect[];
  drivers: DriverImportance[];
}

const sigmoid = (z: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));

export interface FitOptions {
  /** L2 strength. Higher = needs more evidence before trusting a pattern. */
  lambda?: number;
  iterations?: number;
}

/** Fit the model. Returns a model even with no data (everything 0). */
export function fitTaste(obs: TasteObservation[], opts: FitOptions = {}): TasteModel {
  const lambda = opts.lambda ?? 1.5;
  const iterations = opts.iterations ?? 400;
  const rows = obs.map((o) => ({ o, f: featuresOf(o) }));

  const priced = obs.filter((o) => o.price && o.price > 0).map((o) => Math.log2(o.price!));
  const priceMean = priced.length ? priced.reduce((a, b) => a + b, 0) / priced.length : 0;
  const priceSd = priced.length > 1 ? Math.sqrt(priced.reduce((a, b) => a + (b - priceMean) ** 2, 0) / priced.length) || 1 : 1;
  const pz = (o: TasteObservation) => (o.price && o.price > 0 ? (Math.log2(o.price) - priceMean) / priceSd : 0);

  const keys = [...new Set(rows.flatMap((r) => r.f))];
  const idx = new Map(keys.map((k, i) => [k, i]));
  const X = rows.map((r) => r.f.map((k) => idx.get(k)!));
  const Z = rows.map((r) => pz(r.o));
  const y = rows.map((r) => (r.o.outcome === "yes" ? 1 : 0));
  const w = rows.map((r) => r.o.weight);
  const W = w.reduce((a, b) => a + b, 0) || 1;

  const beta = new Float64Array(keys.length);
  let b0 = 0;
  let bp = 0;
  // Start the intercept at the base rate so shrinkage pulls toward "average".
  const base = rows.length ? rows.reduce((a, r, i) => a + w[i] * y[i], 0) / W : 0.5;
  b0 = Math.log(Math.max(0.02, Math.min(0.98, base)) / (1 - Math.max(0.02, Math.min(0.98, base))));

  if (rows.length) {
    // Adam on the mean weighted log-loss + L2 (not on the intercept).
    const lr = 0.08;
    const m = new Float64Array(keys.length + 2);
    const v = new Float64Array(keys.length + 2);
    const g = new Float64Array(keys.length + 2);
    for (let t = 1; t <= iterations; t++) {
      g.fill(0);
      for (let i = 0; i < rows.length; i++) {
        let s = b0 + bp * Z[i];
        for (const j of X[i]) s += beta[j];
        const err = (sigmoid(s) - y[i]) * w[i];
        g[keys.length] += err;
        g[keys.length + 1] += err * Z[i];
        for (const j of X[i]) g[j] += err;
      }
      for (let j = 0; j < keys.length; j++) g[j] = g[j] / W + (lambda / W) * beta[j];
      g[keys.length] /= W;
      g[keys.length + 1] = g[keys.length + 1] / W + (lambda / W) * bp;
      for (let j = 0; j < keys.length + 2; j++) {
        m[j] = 0.9 * m[j] + 0.1 * g[j];
        v[j] = 0.999 * v[j] + 0.001 * g[j] * g[j];
        const step = (lr * (m[j] / (1 - 0.9 ** t))) / (Math.sqrt(v[j] / (1 - 0.999 ** t)) + 1e-8);
        if (j < keys.length) beta[j] -= step;
        else if (j === keys.length) b0 -= step;
        else bp -= step;
      }
    }
  }

  const weights = new Map(keys.map((k, j) => [k, beta[j]]));

  // Raw stats per feature.
  const yesRate = rows.length ? rows.filter((r) => r.o.outcome === "yes").length / rows.length : 0;
  const stats = new Map<string, { seen: number; yes: number; brands: Set<string> }>();
  for (const r of rows) {
    for (const k of r.f) {
      const s = stats.get(k) ?? { seen: 0, yes: 0, brands: new Set<string>() };
      s.seen++;
      if (r.o.outcome === "yes") {
        s.yes++;
        s.brands.add(r.o.brand);
      }
      stats.set(k, s);
    }
  }
  const effects: FeatureEffect[] = keys.map((k) => {
    const s = stats.get(k)!;
    // Smoothed toward their base rate (2 pseudo-observations).
    const rate = (s.yes + 2 * yesRate) / (s.seen + 2);
    return {
      feature: k,
      dim: dimOf(k),
      value: valueOf(k),
      group: DIM_GROUP[dimOf(k)] ?? "shape",
      coef: weights.get(k)!,
      seen: s.seen,
      yes: s.yes,
      lift: yesRate > 0 ? rate / yesRate : 1,
      yesBrands: s.brands.size,
    };
  });
  effects.sort((a, b) => Math.abs(b.coef) - Math.abs(a.coef));

  // How much each group moves their score across what they saw: weighted
  // spread (std dev) of that group's contribution per observation.
  const groups = Object.keys(DRIVER_GROUPS) as DriverGroup[];
  const contrib = new Map<DriverGroup, number[]>(groups.map((gk) => [gk, []]));
  rows.forEach((r, i) => {
    const sums = new Map<DriverGroup, number>(groups.map((gk) => [gk, 0]));
    for (const k of r.f) {
      const gk = DIM_GROUP[dimOf(k)] ?? "shape";
      sums.set(gk, sums.get(gk)! + weights.get(k)!);
    }
    sums.set("price", bp * Z[i]);
    for (const gk of groups) contrib.get(gk)!.push(sums.get(gk)!);
  });
  const spread = (xs: number[]) => {
    if (xs.length < 2) return 0;
    let mean = 0;
    xs.forEach((x, i) => (mean += x * w[i]));
    mean /= W;
    let varr = 0;
    xs.forEach((x, i) => (varr += w[i] * (x - mean) ** 2));
    return Math.sqrt(varr / W);
  };
  const raw = groups.map((gk) => ({ group: gk, s: spread(contrib.get(gk)!) }));
  const total = raw.reduce((a, r) => a + r.s, 0);
  const drivers = raw
    .map((r) => ({ group: r.group, label: DRIVER_GROUPS[r.group], share: total > 0 ? Math.round((r.s / total) * 100) : 0 }))
    .filter((d) => d.share > 0)
    .sort((a, b) => b.share - a.share);

  const decisive = obs.filter((o) => o.source === "swipe" || o.source === "notify" || o.source === "purchase").length;
  const confidence = rows.length === 0 ? "none" : decisive < 15 ? "low" : decisive < 40 ? "medium" : "high";

  return {
    n: rows.length,
    yesRate,
    confidence,
    intercept: b0,
    weights,
    priceCoef: bp / priceSd,
    priceMean,
    priceSd,
    effects,
    drivers,
  };
}

export interface ScoreInput {
  brand: string;
  category: Category;
  attrs: StyleAttributes;
  price: number | null;
  retail: number | null;
  condition: "new" | "used" | null;
}

/** Log-odds they'd say yes. Unknown attributes count as 0 (neutral). */
export function tasteScore(model: TasteModel, s: ScoreInput, opts: { ignorePrice?: boolean } = {}): number {
  let z = model.intercept;
  for (const k of featuresOf(s)) z += model.weights.get(k) ?? 0;
  if (!opts.ignorePrice && s.price && s.price > 0) z += model.priceCoef * (Math.log2(s.price) - model.priceMean);
  return z;
}

export const tasteProbability = (model: TasteModel, s: ScoreInput, opts?: { ignorePrice?: boolean }) =>
  sigmoid(tasteScore(model, s, opts));

/** The attributes of one style that pull them toward yes, strongest first. */
export function reasonsFor(model: TasteModel, s: ScoreInput, limit = 3): FeatureEffect[] {
  const byKey = new Map(model.effects.map((e) => [e.feature, e]));
  return featuresOf(s)
    .map((k) => byKey.get(k))
    .filter((e): e is FeatureEffect => !!e && e.coef > 0.15 && e.yes >= 2)
    .sort((a, b) => b.coef - a.coef)
    .slice(0, limit);
}

/**
 * Price where they'd likely flip to yes (50%), when price is what's in the
 * way. null when price doesn't hurt or the style isn't their taste anyway.
 */
export function priceToYes(model: TasteModel, s: ScoreInput): number | null {
  if (model.priceCoef >= -0.05) return null;
  const z0 = tasteScore(model, s, { ignorePrice: true });
  // z0 + coef * (log2 p - mean) = 0
  const log2p = model.priceMean - z0 / model.priceCoef;
  const p = 2 ** log2p;
  if (!Number.isFinite(p)) return null;
  return Math.round(p / 5) * 5;
}

/**
 * Is their top brand really the reason? Compares their raw yes rate on that
 * brand with what the model predicts for those same styles with the brand's
 * own weight removed. If the rest explains it, it's the colors / shape /
 * story they like, and the brand is a stand-in.
 */
export function brandCheck(model: TasteModel, obs: TasteObservation[]): {
  brand: string;
  seen: number;
  yes: number;
  explainedBy: FeatureEffect[];
  isStandIn: boolean;
} | null {
  const swipes = obs.filter((o) => o.source === "swipe" || o.source === "notify");
  const counts = new Map<string, { seen: number; yes: number }>();
  for (const o of swipes) {
    const c = counts.get(o.brand) ?? { seen: 0, yes: 0 };
    c.seen++;
    if (o.outcome === "yes") c.yes++;
    counts.set(o.brand, c);
  }
  const top = [...counts.entries()].sort((a, b) => b[1].yes - a[1].yes)[0];
  if (!top || top[1].yes < 3) return null;
  const [brand, c] = top;
  const mine = swipes.filter((o) => o.brand === brand);
  const bw = model.weights.get(`brand:${brand}`) ?? 0;
  const raw = c.yes / c.seen;
  const without = mine.reduce((a, o) => a + sigmoid(tasteScore(model, o) - bw), 0) / mine.length;

  // What carries their yeses on this brand, other than the brand.
  const pull = new Map<string, number>();
  for (const o of mine.filter((x) => x.outcome === "yes")) {
    for (const k of featuresOf(o)) {
      if (k.startsWith("brand:") || k.startsWith("category:") || k.startsWith("condition:")) continue;
      const wk = model.weights.get(k) ?? 0;
      if (wk > 0) pull.set(k, (pull.get(k) ?? 0) + wk);
    }
  }
  const byKey = new Map(model.effects.map((e) => [e.feature, e]));
  const explainedBy = [...pull.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => byKey.get(k)!)
    .filter((e) => e && e.yesBrands >= 2)
    // One per group ("earth" color and "earth tones" palette say the same thing).
    .filter((e, i, all) => all.findIndex((x) => x.group === e.group) === i)
    .slice(0, 3);
  return { brand, seen: c.seen, yes: c.yes, explainedBy, isStandIn: raw > 0 && without >= raw * 0.8 && explainedBy.length > 0 };
}
