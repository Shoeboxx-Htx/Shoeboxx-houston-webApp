/** How a pair is named everywhere: site, checkout, emails and admin. */

/**
 * Brand + model without saying the brand twice ("Jordan" + "Air Jordan 1"
 * reads "Air Jordan 1"; "Nike" + "Dunk Low" reads "Nike Dunk Low").
 */
export function pairName(p: { brand: string; model: string }): string {
  const brandWords = p.brand.toLowerCase().split(/\s+x\s+|\s+/).filter(Boolean);
  const model = p.model.toLowerCase();
  return brandWords.some((w) => w.length > 2 && model.includes(w)) ? p.model : `${p.brand} ${p.model}`;
}

/** The name plus its colorway: Air Jordan 1 "Chicago". */
export function pairTitle(p: { brand: string; model: string; colorway?: string | null }): string {
  return p.colorway ? `${pairName(p)} "${p.colorway}"` : pairName(p);
}
