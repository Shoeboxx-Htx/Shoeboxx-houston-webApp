/**
 * What each home page piece shows, from the cached catalog. Pure, so the
 * rules are testable; the home page and the admin preview both use it.
 */
import type { ProductWithUnits } from "@/lib/domain/product";
import { matches, sortProducts } from "@/lib/shop-filter";
import { parseShopParams } from "@/lib/shop-params";
import { MAX_ROW_PRODUCTS, type HomeLayout, type HomeRow } from "@/lib/home-layout";

const newestFirst = (list: ProductWithUnits[]) =>
  [...list].sort((a, b) => +new Date(b.created_at) - +new Date(a.created_at));

/** The pairs in a custom row: picked ones in order (skipping sold out), or a filter's matches. */
export function rowProducts(catalog: ProductWithUnits[], row: HomeRow): ProductWithUnits[] {
  if (row.source === "picked") {
    const byId = new Map(catalog.map((p) => [p.id, p]));
    return row.productIds.map((id) => byId.get(id)).filter((p): p is ProductWithUnits => !!p);
  }
  const f = parseShopParams(Object.fromEntries(new URLSearchParams(row.filter)));
  const scope = f.category ? catalog.filter((p) => p.category === f.category) : catalog;
  return sortProducts(
    scope.filter((p) => matches(p, f)),
    f.sort ?? "newest",
  ).slice(0, MAX_ROW_PRODUCTS);
}

/** "See all" for a filter row; picked rows have no single shop page. */
export function rowHref(row: HomeRow): string | undefined {
  return row.source === "filter" ? `/shop${row.filter}` : undefined;
}

export function justIn(catalog: ProductWithUnits[], limit = 10): ProductWithUnits[] {
  return newestFirst(catalog).slice(0, limit);
}

export function staffPicks(catalog: ProductWithUnits[], limit = 10): ProductWithUnits[] {
  return newestFirst(catalog.filter((p) => p.featured)).slice(0, limit);
}

/**
 * The hero pair: the one the shop chose (if still for sale), otherwise the
 * newest staff pick or arrival with a photo. Null = show the logo.
 */
export function heroProduct(catalog: ProductWithUnits[], hero: HomeLayout["hero"]): ProductWithUnits | null {
  if (hero.mode === "logo") return null;
  const withPhoto = (p: ProductWithUnits | undefined) => (p?.hero_images?.length ? p : undefined);
  if (hero.mode === "product" && hero.productId) {
    const chosen = withPhoto(catalog.find((p) => p.id === hero.productId));
    if (chosen) return chosen;
  }
  return [...staffPicks(catalog), ...justIn(catalog)].find((p) => withPhoto(p)) ?? null;
}
