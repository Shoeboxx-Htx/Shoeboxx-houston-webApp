/**
 * Size vocabulary shared by profiles, the Hunt List and the swipe deck.
 * Unit sizes are free text in the admin ("10", "M 10.5", "10 1/2"), so every
 * comparison goes through normalizeSize().
 */

/** US men's sneaker run shown as chips (product page, onboarding, profile). */
export const SNEAKER_SIZE_RUN = [
  "4", "4.5", "5", "5.5", "6", "6.5", "7", "7.5", "8", "8.5", "9", "9.5",
  "10", "10.5", "11", "11.5", "12", "12.5", "13", "14", "15",
] as const;

export const APPAREL_SIZE_RUN = ["XS", "S", "M", "L", "XL", "XXL"] as const;

/** Max sizes a customer saves per category (matches customers_sizes_max). */
export const MAX_SAVED_SIZES = 6;

/**
 * Canonical form of a size for matching: "M 10.5", "10 1/2", "US10.5",
 * "10.50" -> "10.5"; apparel "xl" -> "XL". Women's sizes keep their prefix
 * ("W 8") so they never match a men's 8.
 */
export function normalizeSize(raw: string | null | undefined): string {
  if (!raw) return "";
  let s = raw.trim().toUpperCase().replace(/\s+/g, " ");
  const women = /^(WMNS|WOMEN'?S?|W)(?=[\s.\d]|$)/.test(s) || /\dW$|\sW$/.test(s);
  s = s
    .replace(/^(US|MEN'?S?|M|WMNS|WOMEN'?S?|W)\.?(?=[\s\d]|$)\s*/, "")
    .replace(/^US\s*/, "")
    .replace(/\s*(US|M|W)$/, "");
  const frac = s.match(/^(\d+)\s*(?:1\/2|½)$/);
  if (frac) s = `${frac[1]}.5`;
  const num = s.match(/^(\d+(?:\.\d+)?)$/);
  if (num) {
    const n = parseFloat(num[1]);
    s = Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
    return women ? `W ${s}` : s;
  }
  if (s === "XXXL" || s === "3XL") return "XXXL";
  if (s === "2XL") return "XXL";
  return s;
}

export function sizesMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeSize(a);
  return na !== "" && na === normalizeSize(b);
}

/** Clean a user-submitted size list: normalized, de-duplicated, capped. */
export function cleanSizeList(sizes: readonly string[]): string[] {
  const out: string[] = [];
  for (const s of sizes) {
    const n = normalizeSize(s);
    if (n && n.length <= 12 && !out.includes(n)) out.push(n);
    if (out.length >= MAX_SAVED_SIZES) break;
  }
  return out;
}
