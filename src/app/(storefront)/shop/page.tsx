import type { Metadata } from "next";
import Link from "next/link";
import { getShop } from "@/lib/queries/products";
import { parseShopParams, buildShopQuery, type RawSearchParams } from "@/lib/shop-params";
import { CATEGORY_LABELS, type Category } from "@/lib/constants";
import { ProductGrid } from "@/components/product/product-grid";
import { ShopToolbar } from "@/components/shop/shop-toolbar";
import { FilterControls } from "@/components/shop/filter-controls";
import { cn } from "@/lib/utils";
import { Search } from "lucide-react";
import { TrackOnMount } from "@/components/customers/track-on-mount";
import { HuntJoinForm } from "@/components/hunt/hunt-join";
import { SNEAKER_SIZE_RUN } from "@/lib/sizes";
import { getShopperContext } from "@/lib/personalize/context";
import { canPersonalize } from "@/lib/personalize/rank";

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

const TABS: { label: string; category?: Category }[] = [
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
  const ctx = await getShopperContext();
  const { products, facets, sort } = await getShop(filters, ctx);
  const forYou = canPersonalize(ctx);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <header className="mb-6">
        <h1 className="font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
          {filters.category ? CATEGORY_LABELS[filters.category] : "Shop"}
        </h1>

        <nav className="mt-5 flex flex-wrap gap-2" aria-label="Categories">
          {TABS.map((tab) => {
            const active = filters.category === tab.category;
            return (
              <Link
                key={tab.label}
                href={`/shop${buildShopQuery({ category: tab.category })}`}
                className={cn(
                  "rounded-full border px-4 py-1.5 font-display text-xs uppercase tracking-widest transition-colors",
                  active
                    ? "border-gold/50 bg-gold/10 text-gold"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <form action="/shop" method="get" role="search" className="mt-5 flex max-w-md items-center gap-2">
          {filters.category && <input type="hidden" name="category" value={filters.category} />}
          <label htmlFor="shop-q" className="sr-only">
            Search
          </label>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="shop-q"
              name="q"
              type="search"
              defaultValue={filters.q ?? ""}
              maxLength={80}
              placeholder="Search brand, model, colorway, style code"
              className="w-full rounded-md border border-input bg-background py-2.5 pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none"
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
      </header>

      <div className="mb-6 border-y border-border/60 py-3">
        <ShopToolbar filters={filters} facets={facets} count={products.length} sort={sort} forYou={forYou} />
        {sort === "for-you" && (
          <p className="mt-2 text-xs text-muted-foreground">
            Sorted for you: your sizes and the brands you look at come first. Everything is still here, and
            prices are the same for everyone.{" "}
            <Link href="/account#personalization" className="underline underline-offset-2 hover:text-foreground">
              Change this
            </Link>
          </p>
        )}
      </div>

      <div className="flex gap-8">
        <aside className="hidden w-56 shrink-0 lg:block">
          <div className="sticky top-24">
            <FilterControls filters={filters} facets={facets} />
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {products.length > 0 ? (
            <ProductGrid products={products} />
          ) : (
            <EmptyState q={filters.q} />
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState({ q }: { q?: string }) {
  if (q) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border px-4 py-16 text-center">
        <p className="font-display text-2xl uppercase text-foreground">We don&rsquo;t have it. Yet.</p>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">
          Nothing in stock matches &ldquo;{q}&rdquo;. Want first dibs when we get one? Tell us your size and
          we&rsquo;ll hunt it.
        </p>
        <HuntJoinForm className="mt-6 w-full max-w-sm" query={q} sizes={[...SNEAKER_SIZE_RUN]} source="search" />
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-24 text-center">
      <p className="font-display text-2xl uppercase text-foreground">
        Nothing matches — yet
      </p>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">
        The rack turns over fast. Loosen your filters, or get on the drop list so
        you&rsquo;re first to know when your size lands.
      </p>
      <Link
        href="/shop"
        className="mt-6 rounded-md border border-gold/40 px-5 py-2.5 font-display text-sm uppercase tracking-widest text-gold hover:bg-gold/10"
      >
        Clear filters
      </Link>
    </div>
  );
}
