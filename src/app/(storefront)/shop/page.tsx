import type { Metadata } from "next";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { getShop } from "@/lib/queries/products";
import {
  GRADE_LABELS,
  activeFilterCount,
  parseShopParams,
  buildShopQuery,
  type RawSearchParams,
  type ShopFacets,
  type ShopFilters,
} from "@/lib/shop-params";
import { CATEGORY_LABELS, type Category } from "@/lib/constants";
import { ProductGrid } from "@/components/product/product-grid";
import { ShopBody, ShopFrame, ShopToolbar } from "@/components/shop/shop-toolbar";
import { FilterControls } from "@/components/shop/filter-controls";
import { TrackOnMount } from "@/components/customers/track-on-mount";
import { HuntJoinForm } from "@/components/hunt/hunt-join";
import { SNEAKER_SIZE_RUN, normalizeSize } from "@/lib/sizes";
import { getShopperContext } from "@/lib/personalize/context";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}): Promise<Metadata> {
  const { category } = parseShopParams(await searchParams);
  const title = category ? CATEGORY_LABELS[category] : "Shop All";
  return {
    title,
    description: `Browse ${title.toLowerCase()} at Shoeboxx Houston — new and certified pre-owned, one pair at a time.`,
  };
}

const CATEGORY_LINKS: { label: string; category?: Category }[] = [
  { label: "All" },
  { label: "Sneakers", category: "sneakers" },
  { label: "Apparel", category: "apparel" },
  { label: "Accessories", category: "accessories" },
];

export default async function ShopPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const filters = parseShopParams(await searchParams);
  const [{ products, facets, sort }, ctx] = await Promise.all([getShop(filters), getShopperContext()]);

  // The only personal touch here: a one-tap "My size" built from the sizes
  // the shopper gave us. Nothing is reordered behind their back.
  const mine = ctx?.sizes.length ? facets.sizes.filter((s) => ctx.sizes.includes(normalizeSize(s))) : [];

  const title = filters.q
    ? `“${filters.q}”`
    : filters.category
      ? CATEGORY_LABELS[filters.category]
      : "Shop all";

  return (
    <ShopFrame>
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-10">
        <header className="sticky top-16 z-30 -mx-4 bg-background/95 px-4 pb-3 pt-5 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-10 lg:px-10 lg:pb-4 lg:pt-6">
          <div className="flex items-end justify-between gap-4">
            <div className="min-w-0">
              {filters.q && <p className="text-sm text-muted-foreground">Search results for</p>}
              <h1 className="truncate text-2xl font-medium tracking-tight text-foreground sm:text-[1.75rem]">
                {title} <span className="tabular-nums text-muted-foreground">({products.length})</span>
              </h1>
            </div>
            <ShopToolbar filters={filters} facets={facets} count={products.length} sort={sort} />
          </div>

          <QuickLinks filters={filters} facets={facets} mine={mine} />
          <ActiveFilters filters={filters} />
        </header>

        {/* Phones: the header search is in the menu, so offer it here too. */}
        <form action="/shop" method="get" role="search" className="mb-4 sm:hidden">
          {filters.category && <input type="hidden" name="category" value={filters.category} />}
          <label htmlFor="shop-q" className="sr-only">
            Search
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="shop-q"
              name="q"
              type="search"
              defaultValue={filters.q ?? ""}
              maxLength={80}
              placeholder="Search brand, model, colorway"
              className="h-11 w-full rounded-full bg-secondary pl-10 pr-4 text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
            />
          </div>
        </form>

        {filters.q && (
          <TrackOnMount
            type={products.length > 0 ? "search" : "search_no_results"}
            query={filters.q}
            results={products.length}
          />
        )}
        {!filters.q && filters.sizes?.length === 1 && (
          <TrackOnMount type="size_select" size={filters.sizes[0]} />
        )}

        <div className="pt-2">
          <ShopBody sidebar={<FilterControls filters={filters} facets={facets} />}>
            {products.length > 0 ? (
              <ProductGrid products={products} />
            ) : (
              <EmptyState q={filters.q} />
            )}
          </ShopBody>
        </div>
      </div>
    </ShopFrame>
  );
}

/**
 * One row of tappable shortcuts under the title: categories, then (for
 * sneakers) high/mid/low and the most-stocked models. The full set lives in
 * the filter panel; this is the fast path.
 */
function QuickLinks({ filters, facets, mine }: { filters: ShopFilters; facets: ShopFacets; mine: string[] }) {
  const base: ShopFilters = { ...filters };
  const sameSet = (a: string[] = [], b: string[] = []) => a.length === b.length && a.every((x) => b.includes(x));
  const mineOn = mine.length > 0 && sameSet(filters.sizes, mine);

  const links: { label: string; href: string; on: boolean }[] = [];
  if (mine.length) {
    links.push({
      label: "My size",
      href: `/shop${buildShopQuery({ ...base, sizes: mineOn ? [] : mine })}`,
      on: mineOn,
    });
  }
  if (!filters.q) {
    for (const c of CATEGORY_LINKS) {
      links.push({
        label: c.label,
        href: `/shop${buildShopQuery({ category: c.category, sort: filters.sort })}`,
        on: filters.category === c.category,
      });
    }
  }
  if (filters.category === "sneakers" || (!filters.category && facets.cuts.length)) {
    for (const cut of facets.cuts) {
      const on = !!filters.cuts?.includes(cut);
      links.push({
        label: `${cut.charAt(0).toUpperCase()}${cut.slice(1)} top`,
        href: `/shop${buildShopQuery({ ...base, cuts: on ? filters.cuts?.filter((c) => c !== cut) : [...(filters.cuts ?? []), cut] })}`,
        on,
      });
    }
  }
  if (filters.category === "sneakers") {
    for (const m of facets.models.slice(0, 5)) {
      const on = !!filters.models?.includes(m);
      links.push({
        label: m,
        href: `/shop${buildShopQuery({ ...base, models: on ? filters.models?.filter((x) => x !== m) : [...(filters.models ?? []), m] })}`,
        on,
      });
    }
  }
  if (links.length < 2) return null;

  return (
    <nav aria-label="Quick filters" className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
      {links.map((l) => (
        <Link key={l.label} href={l.href} scroll={false} data-on={l.on} className="chip" aria-current={l.on ? "true" : undefined}>
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What's applied, each removable in one tap, plus Clear all. */
function ActiveFilters({ filters }: { filters: ShopFilters }) {
  if (activeFilterCount(filters) === 0) return null;
  const chips: { label: string; next: ShopFilters }[] = [];
  const without = <K extends keyof ShopFilters>(key: K, value?: string): ShopFilters => {
    const cur = filters[key];
    return { ...filters, [key]: Array.isArray(cur) && value != null ? cur.filter((v) => v !== value) : undefined };
  };
  for (const s of filters.sizes ?? []) chips.push({ label: `Size ${s}`, next: without("sizes", s) });
  if (filters.justIn) chips.push({ label: "Just in", next: without("justIn") });
  if (filters.belowRetail) chips.push({ label: "Below retail", next: without("belowRetail") });
  for (const g of filters.grades ?? []) chips.push({ label: GRADE_LABELS[g], next: without("grades", g) });
  for (const b of filters.brands ?? []) chips.push({ label: b, next: without("brands", b) });
  if (filters.minPrice != null || filters.maxPrice != null) {
    const label =
      filters.minPrice != null && filters.maxPrice != null
        ? `$${filters.minPrice}–$${filters.maxPrice}`
        : filters.minPrice != null
          ? `$${filters.minPrice}+`
          : `Under $${filters.maxPrice}`;
    chips.push({ label, next: { ...filters, minPrice: undefined, maxPrice: undefined } });
  }
  for (const c of filters.cuts ?? []) chips.push({ label: `${cap(c)} top`, next: without("cuts", c) });
  for (const m of filters.models ?? []) chips.push({ label: m, next: without("models", m) });
  for (const c of filters.colors ?? []) chips.push({ label: c === "earth" ? "Brown / tan" : cap(c), next: without("colors", c) });
  for (const c of filters.collabs ?? []) chips.push({ label: c, next: without("collabs", c) });
  for (const st of filters.styles ?? []) chips.push({ label: cap(st), next: without("styles", st) });
  for (const m of filters.materials ?? []) chips.push({ label: cap(m), next: without("materials", m) });

  return (
    <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:flex-wrap lg:px-0">
      {chips.map((c) => (
        <Link
          key={c.label}
          href={`/shop${buildShopQuery(c.next)}`}
          scroll={false}
          className="inline-flex shrink-0 items-center gap-1 rounded-full border border-border px-3 py-1 text-sm text-foreground hover:bg-secondary"
          aria-label={`Remove filter: ${c.label}`}
        >
          {c.label}
          <X className="size-3.5" aria-hidden />
        </Link>
      ))}
      <Link
        href={`/shop${buildShopQuery({ category: filters.category, q: filters.q, sort: filters.sort })}`}
        scroll={false}
        className="shrink-0 px-2 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        Clear all
      </Link>
    </div>
  );
}


function EmptyState({ q }: { q?: string }) {
  if (q) {
    return (
      <div className="flex flex-col items-center justify-center px-4 py-20 text-center">
        <p className="text-2xl font-medium text-foreground">We don&rsquo;t have it. Yet.</p>
        <p className="mt-2 max-w-sm text-muted-foreground">
          Nothing in stock matches &ldquo;{q}&rdquo;. Tell us your size and we&rsquo;ll let you know when one comes in.
        </p>
        <HuntJoinForm className="mt-6 w-full max-w-sm" query={q} sizes={[...SNEAKER_SIZE_RUN]} source="search" />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center py-24 text-center">
      <p className="text-2xl font-medium text-foreground">Nothing matches yet</p>
      <p className="mt-2 max-w-sm text-muted-foreground">
        The rack turns over fast. Try fewer filters, or check back soon.
      </p>
      <Link href="/shop" className="btn-pill mt-6">
        Clear filters
      </Link>
    </div>
  );
}
