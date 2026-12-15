import type { Category, ConditionGrade } from "@/lib/constants";
import { isUsedGrade } from "@/lib/constants";
import { styleAttributes, type AttributeSource } from "@/lib/taste/attributes";
import type { TasteObservation } from "@/lib/taste/model";

/**
 * Turns one shopper's raw history (swipes, events, purchases) into weighted
 * yes/no observations for the taste model. Pure.
 */

/** Product columns the taste code needs (products or products_public). */
export const TASTE_PRODUCT_COLUMNS =
  "id, slug, brand, model, colorway, category, description, tags, retail_price, hero_images, status, silhouette, cut, colors, materials, collaborator, story_tags, style_tags, release_year, taste_source";
/** The same without the 0050 columns (before that migration runs). */
export const BASE_PRODUCT_COLUMNS = "id, slug, brand, model, colorway, category, description, tags, retail_price, hero_images, status";

/** Empty taste tags (inferred at read time). */
export const NO_TASTE_TAGS = {
  silhouette: null,
  cut: null,
  colors: [] as string[],
  materials: [] as string[],
  collaborator: null,
  story_tags: [] as string[],
  style_tags: [] as string[],
  release_year: null,
  taste_source: null,
} as const;

export interface TasteProduct extends AttributeSource {
  id: string;
  slug: string;
  category: Category;
  retail_price: number | null;
  hero_images: string[];
  status: string;
}

export interface RawSwipe {
  product_id: string;
  action: "pass" | "like" | "hunt";
  shown_price: number | null;
  condition: "new" | "used";
  dwell_ms: number | null;
  created_at: string;
}

export interface RawEvent {
  type: string;
  product_id: string | null;
  created_at: string;
}

export interface RawPurchase {
  product_id: string;
  asking_price: number;
  condition_grade: ConditionGrade;
  sold_at: string | null;
}

/** A pass after this long = tempted (often the price), so it counts less. */
export const SLOW_PASS_MS = 2500;
/** A pass this fast = a clear no. */
export const FAST_PASS_MS = 700;

const EVENT_WEIGHT: Record<string, { weight: number; source: TasteObservation["source"] } | undefined> = {
  product_view: { weight: 0.25, source: "view" },
  size_select: { weight: 0.6, source: "size" },
  checkout_start: { weight: 1.5, source: "checkout" },
  hunt_join: { weight: 1.5, source: "hunt" },
};

export function buildObservations(input: {
  products: Map<string, TasteProduct>;
  swipes?: RawSwipe[];
  events?: RawEvent[];
  purchases?: RawPurchase[];
}): TasteObservation[] {
  const out: TasteObservation[] = [];
  const attrCache = new Map<string, ReturnType<typeof styleAttributes>>();
  const base = (pid: string) => {
    const p = input.products.get(pid);
    if (!p) return null;
    let attrs = attrCache.get(pid);
    if (!attrs) {
      attrs = styleAttributes(p);
      attrCache.set(pid, attrs);
    }
    return { productId: pid, brand: p.brand, category: p.category, attrs, retail: p.retail_price };
  };

  // Swipes: latest per style + condition (a condition pair counts twice).
  const latest = new Map<string, RawSwipe>();
  for (const s of input.swipes ?? []) {
    const k = `${s.product_id}|${s.condition}`;
    const prev = latest.get(k);
    if (!prev || prev.created_at < s.created_at) latest.set(k, s);
  }
  for (const s of latest.values()) {
    const b = base(s.product_id);
    if (!b) continue;
    const yes = s.action !== "pass";
    const dwell = s.dwell_ms ?? null;
    const weight = s.action === "hunt" ? 1.5 : yes ? 1 : dwell != null && dwell >= SLOW_PASS_MS ? 0.6 : dwell != null && dwell < FAST_PASS_MS ? 1.2 : 1;
    out.push({
      ...b,
      price: s.shown_price != null ? Number(s.shown_price) : null,
      condition: s.condition,
      outcome: yes ? "yes" : "no",
      weight,
      source: s.action === "hunt" ? "notify" : "swipe",
      dwellMs: dwell,
      at: s.created_at,
    });
  }

  // Events: positive interest only. One per style and type (ten views of
  // the same pair are one signal).
  const seenEvent = new Set<string>();
  for (const e of input.events ?? []) {
    const w = EVENT_WEIGHT[e.type];
    if (!w || !e.product_id) continue;
    const k = `${e.type}|${e.product_id}`;
    if (seenEvent.has(k)) continue;
    seenEvent.add(k);
    const b = base(e.product_id);
    if (!b) continue;
    out.push({ ...b, price: null, condition: null, outcome: "yes", weight: w.weight, source: w.source, at: e.created_at });
  }

  for (const u of input.purchases ?? []) {
    const b = base(u.product_id);
    if (!b) continue;
    out.push({
      ...b,
      price: Number(u.asking_price),
      condition: isUsedGrade(u.condition_grade) ? "used" : "new",
      outcome: "yes",
      weight: 3,
      source: "purchase",
      at: u.sold_at ?? undefined,
    });
  }
  return out;
}

/** Normalizes a products / products_public row into a TasteProduct. */
export function toTasteProduct(p: {
  id: string;
  slug: string;
  brand: string;
  model: string;
  colorway: string | null;
  category: Category;
  description: string | null;
  tags: string[] | null;
  retail_price: number | string | null;
  hero_images: string[] | null;
  status: string;
  silhouette?: string | null;
  cut?: "low" | "mid" | "high" | null;
  colors?: string[] | null;
  materials?: string[] | null;
  collaborator?: string | null;
  story_tags?: string[] | null;
  style_tags?: string[] | null;
  release_year?: number | null;
  taste_source?: "staff" | null;
}): TasteProduct {
  return {
    ...NO_TASTE_TAGS,
    ...p,
    retail_price: p.retail_price != null ? Number(p.retail_price) : null,
    hero_images: p.hero_images ?? [],
  };
}
