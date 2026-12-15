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

const oftener = (lift: number) => (lift >= 1.95 ? `${Math.round(lift)}× more often` : "more often");

function insightFor(e: FeatureEffect): ShopperInsight | null {
  const p = phrase(e.feature);
  switch (e.group) {
    case "materials":
      return {
        key: e.feature,
        title: `You're a ${p} person`,
        body:
          e.yesBrands >= 2
            ? `${capitalize(p)} keeps winning you over, from ${e.yesBrands} different brands. Most people never notice what texture they go for.`
            : `${e.yes} of the ${e.seen} ${p} pairs you saw got a yes. Most people never notice what texture they go for.`,
      };
    case "colors":
      return {
        key: e.feature,
        title: e.yesBrands >= 3 ? "It's the colors, not the logo" : `Your colors: ${p}`,
        body:
          e.yesBrands >= 3
            ? `You picked ${p} from ${e.yesBrands} different brands. That's your eye, not a brand habit.`
            : `You go for ${p} ${oftener(e.lift)} than anything else.`,
      };
    case "story":
      if (e.dim === "collab") {
        return { key: e.feature, title: `${e.value} has your attention`, body: `You stopped for ${e.value} every time it came up. You know the story behind the pair.` };
      }
      return {
        key: e.feature,
        title: "You buy the story",
        body: `${capitalize(p)} got your yes ${oftener(e.lift)} than everything else. You care where a pair comes from.`,
      };
    case "era":
      return {
        key: e.feature,
        title: `You've got an eye for ${e.value} design`,
        body: `Shapes first drawn in the ${e.value} keep pulling you in, whatever the brand or color.`,
      };
    case "shape":
      if (e.dim === "silhouette") {
        return { key: e.feature, title: "You know your shape", body: `The ${e.value} keeps getting your yes, whatever the colorway.` };
      }
      return { key: e.feature, title: `${capitalize(p)} are your thing`, body: `You go for ${p} ${oftener(e.lift)} than other shapes.` };
    case "hype":
      if (e.value === "near retail") {
        return { key: e.feature, title: "You don't chase hype", body: "You pick the great pairs most people scroll past. That's how the good ones end up in your closet." };
      }
      return { key: e.feature, title: "You've got grail taste", body: "The pairs you stop for are the ones everyone else is hunting." };
    case "condition":
      if (e.value === "used") {
        return { key: e.feature, title: "You know a smart buy", body: "A clean used pair at the right price wins you over. Some of the best stuff here is pre-owned." };
      }
      return null;
    default:
      return null;
  }
}

/** Order of preference: the less obvious, the better. */
const GROUP_RANK: Record<string, number> = { story: 0, materials: 1, colors: 2, era: 3, shape: 4, hype: 5, condition: 6 };

export function shopperInsights(model: TasteModel, obs: TasteObservation[], limit = 3): ShopperInsight[] {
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
      title: `It's not really about ${check.brand}`,
      body: `Your ${check.brand} picks had ${why} in common, and you went for the same thing from other brands too. That's what you actually go for.`,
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
        title: `${check.brand}, for real`,
        body: `Even when the colors and shapes change, ${check.brand} still wins you over. That's real loyalty.`,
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
