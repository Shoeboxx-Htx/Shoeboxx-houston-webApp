import { brandCheck, type FeatureEffect, type TasteModel, type TasteObservation } from "@/lib/taste/model";
import { capitalize, phrase } from "@/lib/taste/phrases";

/**
 * What a SHOPPER sees after swiping: two or three short, flattering things
 * about their taste they may not have noticed, and nothing that reads like
 * surveillance (no price ceilings, no pass counts, no percentages of
 * everything). Each one points at something they could buy. The full
 * picture is for staff only (playbook.ts).
 */

export interface ShopperInsight {
  key: string;
  title: string;
  body: string;
}

/** Their taste in a few words, for the share card: "Story collector". */
export interface TasteIdentity {
  title: string;
  traits: string[];
}

const MIN_YES = 3;

function strongPositives(model: TasteModel): FeatureEffect[] {
  return model.effects.filter((e) => e.coef > 0.25 && e.yes >= MIN_YES && e.lift >= 1.15);
}


function insightFor(e: FeatureEffect): ShopperInsight | null {
  const p = phrase(e.feature);
  const brands = e.yesBrands >= 2 ? `, from ${e.yesBrands} different brands` : "";
  switch (e.group) {
    case "materials":
      return { key: e.feature, title: `You seem to go for ${p}`, body: `It came up in ${e.yes} of your picks${brands}.` };
    case "colors":
      return {
        key: e.feature,
        title: `${capitalize(p)} seem to catch your eye`,
        body: e.yesBrands >= 2 ? `They showed up in your picks${brands}.` : `They came up in ${e.yes} of your picks.`,
      };
    case "story":
      if (e.dim === "collab") {
        return { key: e.feature, title: `${e.value} might be on your radar`, body: `You picked it ${e.yes === e.seen ? "each time" : `${e.yes} times`} it came up.` };
      }
      return { key: e.feature, title: `You might be into ${p}`, body: `They got more of your picks than the rest.` };
    case "era":
      return { key: e.feature, title: `${capitalize(e.value)} designs seem to stand out to you`, body: `Whatever the brand or color.` };
    case "shape":
      if (e.dim === "silhouette") {
        return { key: e.feature, title: `The ${e.value} keeps coming up`, body: `In ${e.yes} of your picks, across different colorways.` };
      }
      return { key: e.feature, title: `You seem to lean toward ${p}`, body: `They got more of your picks than other shapes.` };
    case "hype":
      if (e.value === "near retail") {
        return { key: e.feature, title: "You might have an eye for sleepers", body: "A lot of your picks are pairs most people scroll past." };
      }
      return { key: e.feature, title: "You seem to stop for the big ones", body: "Your picks lean toward the pairs everyone's hunting." };
    case "condition":
      if (e.value === "used") {
        return { key: e.feature, title: "A clean used pair seems fine by you", body: "Some of the best stuff here is pre-owned." };
      }
      return null;
    default:
      return null;
  }
}

/** Order of preference: the less obvious, the better. */
const GROUP_RANK: Record<string, number> = { story: 0, materials: 1, colors: 2, era: 3, shape: 4, hype: 5, condition: 6 };

export function shopperInsights(model: TasteModel, obs: TasteObservation[], limit = 2): ShopperInsight[] {
  if (model.confidence === "none") return [];
  const out: ShopperInsight[] = [];

  // "9 of 12 Jordans" isn't the real reason. Say what is.
  const check = brandCheck(model, obs);
  if (check?.isStandIn && check.explainedBy[0]) {
    const why = check.explainedBy
      .slice(0, 2)
      .map((e) => phrase(e.feature))
      .join(" and ");
    out.push({
      key: `standin:${check.brand}`,
      title: `Maybe it's not just the ${check.brand} logo`,
      body: `Your ${check.brand} picks had ${why} in common, and so did picks from other brands.`,
    });
  }

  const used = new Set(out.map((o) => o.key));
  const usedGroups = new Set<string>(check?.isStandIn ? [check.explainedBy[0]?.group ?? ""] : []);
  const candidates = strongPositives(model)
    .filter((e) => e.group in GROUP_RANK)
    .sort((a, b) => GROUP_RANK[a.group] - GROUP_RANK[b.group] || b.coef - a.coef);
  for (const e of candidates) {
    if (out.length >= limit) break;
    if (used.has(e.feature) || usedGroups.has(e.group)) continue;
    const i = insightFor(e);
    if (!i) continue;
    out.push(i);
    used.add(e.feature);
    usedGroups.add(e.group);
  }

  // A real brand loyalist (the brand still wins after everything else).
  if (out.length < limit && check && !check.isStandIn) {
    const w = model.weights.get(`brand:${check.brand}`) ?? 0;
    if (w > 0.4) {
      out.push({
        key: `loyal:${check.brand}`,
        title: `${check.brand} seems to win you over`,
        body: `Even when the colors and shapes change.`,
      });
    }
  }
  return out.slice(0, limit);
}

const IDENTITY: Record<string, string> = {
  story: "Story collector",
  materials: "Texture person",
  colors: "Colorway hunter",
  era: "Retro eye",
  shape: "Shape loyalist",
  hype: "Grail hunter",
  brand: "Brand loyalist",
  condition: "Smart buyer",
};

export function tasteIdentity(model: TasteModel): TasteIdentity {
  const pos = strongPositives(model).filter((e) => e.group !== "category" && e.group !== "price");
  const lead = model.drivers.find((d) => d.group in IDENTITY && pos.some((e) => e.group === d.group));
  let title = lead ? IDENTITY[lead.group] : "Still figuring it out";
  if (lead?.group === "hype" && pos.some((e) => e.feature === "hype:near retail")) title = "Under the radar";
  const traits = [...new Set(pos.slice(0, 6).map((e) => capitalize(e.dim === "collab" ? e.value : phrase(e.feature))))].slice(0, 3);
  return { title, traits };
}
