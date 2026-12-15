/**
 * Ready-to-paste captions for Instagram and TikTok. Plain templates, no AI:
 * what it is, sizes, price, where to get it, a few hashtags. Only public
 * listing data goes in (asking prices of pairs for sale, never sold prices).
 */
export type Platform = "instagram" | "tiktok";

export interface CaptionPair {
  brand: string;
  model: string;
  colorway: string | null;
  sizes: string[];
  /** Lowest asking price in stock (or the featured pair's). */
  price: number | null;
  /** The featured pair, if one was picked. */
  unit?: { size: string; grade: string } | null;
}

export interface CaptionInput {
  pairs: CaptionPair[];
  headline?: string | null;
  /** Price drop: what it was. */
  wasPrice?: number | null;
  shortUrl: string;
  shopName: string;
  /** "Houston, TX": the part before the comma is used. */
  city: string;
  instagramHandle?: string | null;
}

/** "Jordan" + "Air Jordan 1" reads "Air Jordan 1", not "Jordan Air Jordan 1". */
export function pairName(brand: string, model: string): string {
  if (!brand) return model;
  return model.toLowerCase().includes(brand.toLowerCase()) ? model : `${brand} ${model}`.trim();
}

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function hashtag(text: string): string {
  const t = text
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "")
    .toLowerCase();
  return t ? `#${t}` : "";
}

function cityName(city: string): string {
  return city.replace(/,.*$/, "").trim();
}

function sizeText(sizes: string[], max = 8): string {
  if (sizes.length === 0) return "";
  const shown = sizes.slice(0, max).join(", ");
  return sizes.length > max ? `${shown} +${sizes.length - max} more` : shown;
}

function tags(input: CaptionInput, platform: Platform): string {
  const brands = [...new Set(input.pairs.map((p) => p.brand))].slice(0, 2);
  const set = [
    ...brands.map(hashtag),
    hashtag(`${cityName(input.city)} sneakers`),
    "#sneakers",
    platform === "tiktok" ? "#sneakertok" : "#sneakerhead",
  ].filter(Boolean);
  // Short on purpose: 3-5 relevant tags read better than a wall of them.
  return [...new Set(set)].slice(0, 5).join(" ");
}

export function buildCaption(input: CaptionInput, platform: Platform): string {
  const lines: string[] = [];
  const link =
    platform === "instagram" ? `Link in bio, or ${input.shortUrl}` : `Shop: ${input.shortUrl} (link in bio)`;

  if (input.pairs.length === 0) {
    // A plain link post (a page, not pairs).
    lines.push(input.headline?.trim() || `New at ${input.shopName}`);
  } else if (input.pairs.length === 1) {
    const p = input.pairs[0];
    const name = pairName(p.brand, p.model);
    lines.push(input.headline?.trim() || (input.wasPrice ? "Price drop" : "Just in"));
    lines.push(p.colorway ? `${name} "${p.colorway}"` : name);
    if (p.unit) {
      const grade = p.unit.grade === "DS" ? "Brand new" : `Condition ${p.unit.grade}`;
      lines.push(`Size ${p.unit.size} · ${grade}`);
    } else if (p.sizes.length) {
      lines.push(`Sizes: ${sizeText(p.sizes)}`);
    }
    if (p.price != null) {
      lines.push(input.wasPrice ? `Now ${usd(p.price)} (was ${usd(input.wasPrice)})` : usd(p.price));
    }
  } else {
    lines.push(input.headline?.trim() || "New drop");
    for (const p of input.pairs.slice(0, 6)) {
      const price = p.price != null ? ` · from ${usd(p.price)}` : "";
      lines.push(`• ${pairName(p.brand, p.model)}${price}`);
    }
  }

  lines.push("");
  lines.push(`Pickup today in ${cityName(input.city)} or we ship. ${link}`);
  if (platform === "tiktok" && input.instagramHandle) {
    lines.push(`IG: @${input.instagramHandle.replace(/^@/, "")}`);
  }
  lines.push("");
  lines.push(tags(input, platform));
  return lines.join("\n").trim();
}
