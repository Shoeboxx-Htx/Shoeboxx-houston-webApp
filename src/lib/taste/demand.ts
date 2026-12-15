import { styleAttributes } from "@/lib/taste/attributes";
import { featuresOf, dimOf, DIM_LABEL } from "@/lib/taste/model";
import type { TasteProduct } from "@/lib/taste/observations";
import { capitalize, chip } from "@/lib/taste/phrases";

/**
 * Store-wide: which attributes win swipes across everyone (suede vs patent,
 * earth tones vs bold, collabs vs general releases). For buying and for
 * what to put first on the site. Pure.
 */

export interface AttributeDemand {
  feature: string;
  dim: string;
  dimLabel: string;
  label: string;
  swipes: number;
  people: number;
  yesRate: number;
  /** Yes rate vs the store-wide yes rate. */
  lift: number;
}

const SKIP = new Set(["brand", "category", "condition", "hype"]);

export function attributeDemand(
  swipes: { product_id: string; action: "pass" | "like" | "hunt"; who: string }[],
  products: Map<string, TasteProduct>,
  minSwipes = 10,
): AttributeDemand[] {
  const attrs = new Map<string, string[]>();
  const by = new Map<string, { n: number; yes: number; who: Set<string> }>();
  let total = 0;
  let totalYes = 0;
  for (const s of swipes) {
    const p = products.get(s.product_id);
    if (!p) continue;
    let fs = attrs.get(p.id);
    if (!fs) {
      fs = featuresOf({ brand: p.brand, category: p.category, attrs: styleAttributes(p), price: null, retail: null, condition: null }).filter(
        (f) => !SKIP.has(dimOf(f)),
      );
      attrs.set(p.id, fs);
    }
    const yes = s.action !== "pass";
    total++;
    if (yes) totalYes++;
    for (const f of fs) {
      const b = by.get(f) ?? { n: 0, yes: 0, who: new Set<string>() };
      b.n++;
      if (yes) b.yes++;
      b.who.add(s.who);
      by.set(f, b);
    }
  }
  const base = total ? totalYes / total : 0;
  return [...by.entries()]
    .filter(([, b]) => b.n >= minSwipes && b.who.size >= 3)
    .map(([feature, b]) => {
      const dim = dimOf(feature);
      const value = feature.slice(dim.length + 1);
      return {
        feature,
        dim,
        dimLabel: DIM_LABEL[dim] ?? dim,
        label: capitalize(chip({ feature, dim, value })),
        swipes: b.n,
        people: b.who.size,
        yesRate: b.yes / b.n,
        lift: base > 0 ? b.yes / b.n / base : 1,
      };
    })
    .sort((a, b) => b.lift - a.lift);
}
