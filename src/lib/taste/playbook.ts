import {
  brandCheck,
  priceToYes,
  tasteProbability,
  type DriverImportance,
  type FeatureEffect,
  type TasteModel,
  type TasteObservation,
} from "@/lib/taste/model";
import { SLOW_PASS_MS } from "@/lib/taste/observations";
import { capitalize, chip, phrase } from "@/lib/taste/phrases";

/**
 * The STAFF view of a shopper's taste: what actually drives their yes, what
 * turns them off, how price and condition move them, and how to sell to
 * them. Never shown to the shopper. Pure.
 */

export interface Evidence {
  feature: string;
  label: string;
  group: string;
  coef: number;
  /** "7 of 8 yes · 4 brands" */
  detail: string;
}

export interface NearMiss {
  productId: string;
  shownPrice: number;
  /** Where they'd likely say yes. */
  offerAt: number;
  match: number;
}

export interface Playbook {
  archetypes: string[];
  drivers: DriverImportance[];
  likes: Evidence[];
  dislikes: Evidence[];
  brand: ReturnType<typeof brandCheck>;
  price: {
    sensitivity: "very" | "some" | "low" | "unknown";
    /** Yes odds change for +50% price, e.g. 0.6 = odds drop 40%. */
    oddsAtPlus50: number | null;
    band: { low: number; high: number } | null;
  };
  condition: "new_only" | "used_ok" | "prefers_used" | "unknown";
  pitch: string[];
  nearMisses: NearMiss[];
  decisiveness: { yesRate: number; medianDwellMs: number | null; label: string } | null;
  confidence: TasteModel["confidence"];
}

const ARCHETYPE: Record<string, (m: TasteModel, top: FeatureEffect[]) => string> = {
  colors: () => "Colorway hunter",
  materials: () => "Texture / material buyer",
  shape: () => "Silhouette loyalist",
  story: () => "Story & collab collector",
  brand: () => "Brand loyalist",
  era: (_m, top) => (top.some((e) => e.dim === "era" && /'[5-9]0s/.test(e.value)) ? "Retro head" : "Modern-design fan"),
  hype: (_m, top) => (top.some((e) => e.feature === "hype:near retail") ? "Under-the-radar buyer" : "Hype chaser"),
  price: (m) => (m.priceCoef < 0 ? "Deal-driven" : "Pays for the best pair"),
  condition: (_m, top) => (top.some((e) => e.feature === "condition:used") ? "Used-deal hunter" : "Deadstock purist"),
  category: (_m, top) => (top.some((e) => e.feature === "category:clothing") ? "Clothing first" : "Shoes first"),
};

function evidence(e: FeatureEffect): Evidence {
  const parts = [`${e.yes} of ${e.seen} yes`];
  if (e.yesBrands >= 2 && e.dim !== "brand") parts.push(`${e.yesBrands} brands`);
  return { feature: e.feature, label: capitalize(chip(e)), group: e.group, coef: e.coef, detail: parts.join(" · ") };
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function playbook(model: TasteModel, obs: TasteObservation[]): Playbook {
  const likes = model.effects.filter((e) => e.coef > 0.2 && e.yes >= 2).slice(0, 10);
  const dislikes = model.effects.filter((e) => e.coef < -0.2 && e.seen >= 2).slice(0, 6);

  const archetypes = model.drivers
    .filter((d) => d.share >= 12)
    .slice(0, 2)
    .map((d) => ARCHETYPE[d.group]?.(model, likes))
    .filter((x): x is string => !!x);

  // Price: odds multiplier for +50%.
  const priced = obs.filter((o) => o.price && (o.source === "swipe" || o.source === "notify")).length;
  const oddsAtPlus50 = priced >= 8 ? Math.exp(model.priceCoef * Math.log2(1.5)) : null;
  const sensitivity = oddsAtPlus50 == null ? "unknown" : oddsAtPlus50 < 0.55 ? "very" : oddsAtPlus50 < 0.85 ? "some" : "low";
  const yesPrices = obs.filter((o) => o.outcome === "yes" && o.price).map((o) => o.price!).sort((a, b) => a - b);
  const r10 = (n: number) => Math.round(n / 10) * 10;
  const band = yesPrices.length >= 3 ? { low: r10(quantile(yesPrices, 0.25)), high: r10(quantile(yesPrices, 0.75)) } : null;

  // Condition stance from the model, with counts behind it.
  const cond = obs.filter((o) => o.condition && (o.source === "swipe" || o.source === "notify" || o.source === "purchase"));
  const used = cond.filter((o) => o.condition === "used");
  const nw = cond.filter((o) => o.condition === "new");
  let condition: Playbook["condition"] = "unknown";
  if (used.length >= 3) {
    const ur = used.filter((o) => o.outcome === "yes").length / used.length;
    const nr = nw.length ? nw.filter((o) => o.outcome === "yes").length / nw.length : 0.5;
    condition = ur < 0.15 ? "new_only" : ur > nr + 0.15 ? "prefers_used" : "used_ok";
  }

  const brand = brandCheck(model, obs);

  // Tempted but passed: long look, good match apart from price.
  const nearMisses: NearMiss[] = [];
  for (const o of obs) {
    if (o.outcome !== "no" || o.source !== "swipe" || !o.price || (o.dwellMs ?? 0) < SLOW_PASS_MS) continue;
    const match = tasteProbability(model, o, { ignorePrice: true });
    const offerAt = priceToYes(model, o);
    if (match < 0.5 || offerAt == null || offerAt >= o.price || offerAt < o.price * 0.6) continue;
    nearMisses.push({ productId: o.productId, shownPrice: o.price, offerAt, match });
  }
  nearMisses.sort((a, b) => b.match - a.match);

  // Decisiveness.
  const sw = obs.filter((o) => o.source === "swipe" || o.source === "notify");
  const dwell = sw.map((o) => o.dwellMs).filter((d): d is number => d != null).sort((a, b) => a - b);
  const yesRate = sw.length ? sw.filter((o) => o.outcome === "yes").length / sw.length : 0;
  const decisiveness = sw.length >= 10
    ? {
        yesRate,
        medianDwellMs: dwell.length ? Math.round(quantile(dwell, 0.5)) : null,
        label: yesRate < 0.2 ? "Picky: says yes rarely, so a yes means a lot" : yesRate > 0.6 ? "Easy to please: likes most of what they see" : "Selective",
      }
    : null;

  // How to sell to them.
  const pitch: string[] = [];
  if (brand?.isStandIn && brand.explainedBy[0]) {
    pitch.push(
      `Don't sell them on ${brand.brand}. Their ${brand.brand} yeses are explained by ${brand.explainedBy.map((e) => phrase(e.feature)).join(", ")}; lead with that.`,
    );
  } else if (brand && (model.weights.get(`brand:${brand.brand}`) ?? 0) > 0.4) {
    pitch.push(`Real ${brand.brand} loyalty: it still wins after colors and shape are accounted for. New ${brand.brand} arrivals are a safe first text.`);
  }
  const lead = likes.find((e) => e.group !== "brand" && e.group !== "category" && e.group !== "condition");
  if (lead) pitch.push(`Lead with ${phrase(lead.feature)}: open the text or the counter pitch with it (${evidence(lead).detail}).`);
  const second = likes.find((e) => lead && e.group !== lead.group && e.group !== "brand" && e.group !== "category" && e.group !== "condition");
  if (second) pitch.push(`Then ${phrase(second.feature)}. Photos and captions should show it.`);
  const story = likes.find((e) => e.group === "story");
  if (story && story !== lead && story !== second) pitch.push(`Tell the story: ${phrase(story.feature)} land with them.`);
  if (dislikes[0]) pitch.push(`Skip ${dislikes.slice(0, 3).map((e) => phrase(e.feature)).join(", ")}; they pass on it.`);
  if (sensitivity === "very") pitch.push("Price moves them a lot. Use the near-miss list for targeted offers, and show the in-size price first.");
  if (sensitivity === "low") pitch.push("Price barely changes their answer. Show the best pair, not the cheapest.");
  if (condition === "new_only") pitch.push("Deadstock only. Don't pitch used.");
  if (condition === "prefers_used") pitch.push("Leans toward clean used deals. Pitch fresh used intake first.");
  if (band) pitch.push(`Comfort zone $${band.low}–${band.high}.`);

  return {
    archetypes: [...new Set(archetypes)],
    drivers: model.drivers,
    likes: likes.map(evidence),
    dislikes: dislikes.map(evidence),
    brand,
    price: { sensitivity, oddsAtPlus50, band },
    condition,
    pitch,
    nearMisses: nearMisses.slice(0, 6),
    decisiveness,
    confidence: model.confidence,
  };
}
