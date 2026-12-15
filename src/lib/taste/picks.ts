import { normalizeSize } from "@/lib/sizes";
import { isUsedGrade, type ConditionGrade } from "@/lib/constants";
import { styleAttributes } from "@/lib/taste/attributes";
import { reasonsFor, tasteProbability, type FeatureEffect, type TasteModel } from "@/lib/taste/model";
import type { TasteProduct } from "@/lib/taste/observations";

/**
 * In-stock pairs ranked by how likely THIS shopper is to say yes, with the
 * attributes that make it a match. Used for "Picked for your taste" on the
 * swipe results and "Pitch these" on the admin profile. Only reorders what's
 * really for sale at the price everyone pays.
 */

export interface StockUnit {
  id: string;
  product_id: string;
  size: string;
  condition_grade: ConditionGrade;
  asking_price: number;
  unit_photos: string[];
}

export interface Pick {
  productId: string;
  unitId: string;
  slug: string;
  brand: string;
  model: string;
  colorway: string | null;
  image: string | null;
  size: string;
  grade: ConditionGrade;
  price: number;
  /** 0–1 chance of a yes, from the model. */
  match: number;
  reasons: FeatureEffect[];
}

const ONE_SIZE = new Set(["OS", "ONE SIZE", "O/S"]);

export function rankPicks(opts: {
  model: TasteModel;
  products: Map<string, TasteProduct>;
  units: StockUnit[];
  shoeSizes: string[];
  apparelSizes: string[];
  /** Styles to leave out (already bought, already shown). */
  exclude?: Set<string>;
  limit?: number;
  /** Require at least one reason (a real taste match, not just "it's in stock"). */
  needReason?: boolean;
}): Pick[] {
  const shoe = new Set(opts.shoeSizes.map(normalizeSize).filter(Boolean));
  const apparel = new Set(opts.apparelSizes.map(normalizeSize).filter(Boolean));
  const fits = (category: string, size: string) => {
    const n = normalizeSize(size);
    if (category === "sneakers") return shoe.size === 0 || shoe.has(n);
    if (category === "apparel") return apparel.size === 0 || apparel.has(n);
    return ONE_SIZE.has(n.toUpperCase()) || apparel.has(n) || apparel.size === 0;
  };

  const best = new Map<string, Pick>();
  for (const u of opts.units) {
    const p = opts.products.get(u.product_id);
    if (!p || p.status !== "live" || opts.exclude?.has(p.id) || !fits(p.category, u.size)) continue;
    const input = {
      brand: p.brand,
      category: p.category,
      attrs: styleAttributes(p),
      price: u.asking_price,
      retail: p.retail_price,
      condition: (isUsedGrade(u.condition_grade) ? "used" : "new") as "new" | "used",
    };
    const match = tasteProbability(opts.model, input);
    const prev = best.get(p.id);
    if (prev && prev.match >= match) continue;
    best.set(p.id, {
      productId: p.id,
      unitId: u.id,
      slug: p.slug,
      brand: p.brand,
      model: p.model,
      colorway: p.colorway,
      image: u.unit_photos[0] ?? p.hero_images[0] ?? null,
      size: u.size,
      grade: u.condition_grade,
      price: u.asking_price,
      match,
      reasons: reasonsFor(opts.model, input),
    });
  }
  return [...best.values()]
    .filter((p) => !opts.needReason || p.reasons.length > 0)
    .sort((a, b) => b.match - a.match)
    .slice(0, opts.limit ?? 6);
}
