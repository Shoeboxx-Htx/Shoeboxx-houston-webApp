import type { FeatureEffect } from "@/lib/taste/model";

/** Plain-English names for taste attributes, as a shopper would say them. */

const VALUE_PHRASE: Record<string, string> = {
  "color:earth": "earth tones",
  "color:cream": "cream and sail tones",
  "color:metallic": "metallic hits",
  "color:multi": "loud multicolor pairs",
  "palette:earth tones": "earth tones",
  "palette:neutrals": "neutral colorways",
  "palette:bold color": "bold color",
  "palette:monochrome": "tonal, one-color pairs",
  "palette:pastel": "pastels",
  "palette:metallic": "metallic details",
  "cut:low-top": "low-tops",
  "cut:mid-top": "mids",
  "cut:high-top": "high-tops",
  "story:collab": "collabs",
  "story:OG colorway": "OG colorways",
  "story:retro reissue": "retro reissues",
  "story:player exclusive": "player exclusives",
  "story:sample / F&F": "samples and friends-and-family pairs",
  "story:pop culture": "pop-culture stories",
  "story:holiday": "holiday drops",
  "story:Houston": "Houston-inspired pairs",
  "story:city story": "city-inspired colorways",
  "story:sports moment": "pairs tied to big sports moments",
  "story:remix colorway": "remixed colorways (reverse, what-the)",
  "story:cause / community": "pairs with a cause behind them",
  "story:limited run": "limited runs",
  "story:vintage / archive": "vintage and archive pieces",
  "style:basketball heritage": "basketball-heritage shapes",
  "style:runner": "classic runners",
  "style:tech runner": "techy runners",
  "style:dad runner": "dad runners",
  "style:hype runner": "hype runners",
  "style:terrace": "slim terrace shoes",
  "style:skate": "skate shoes",
  "style:chunky": "chunky shapes",
  "style:futuristic": "futuristic shapes",
  "style:classic canvas": "classic canvas",
  "style:comfort": "comfort pairs",
  "style:boots": "boots",
  "style:outdoor": "outdoor gear",
  "style:luxury": "luxury pieces",
  "style:hype streetwear": "hype streetwear",
  "style:streetwear": "streetwear",
  "style:outerwear": "outerwear",
  "hype:big resale premium": "the most hyped pairs",
  "hype:some resale premium": "pairs with a little buzz",
  "hype:near retail": "under-the-radar pairs",
  "condition:used": "clean used pairs",
  "condition:new": "deadstock pairs",
  "category:shoes": "shoes",
  "category:clothing": "clothing",
  "category:accessories": "accessories",
};

export function phrase(feature: string): string {
  if (VALUE_PHRASE[feature]) return VALUE_PHRASE[feature];
  const i = feature.indexOf(":");
  const dim = feature.slice(0, i);
  const value = feature.slice(i + 1);
  switch (dim) {
    case "color":
      return value;
    case "material":
      return value;
    case "collab":
      return `${value} collabs`;
    case "era":
      return `${value} designs`;
    case "silhouette":
      return value;
    case "brand":
      return value;
    default:
      return value;
  }
}

/** Short chip label: "suede", "Travis Scott", "'80s design". */
export function chip(e: Pick<FeatureEffect, "feature" | "dim" | "value">): string {
  if (e.dim === "collab") return e.value;
  if (e.dim === "era") return `${e.value} design`;
  return phrase(e.feature);
}

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
