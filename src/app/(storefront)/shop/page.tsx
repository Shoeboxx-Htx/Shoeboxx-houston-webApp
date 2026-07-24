import type { Metadata } from "next";
import Link from "next/link";
import { getShop } from "@/lib/queries/products";
import { parseShopParams, buildShopQuery, type RawSearchParams } from "@/lib/shop-params";
import { CATEGORY_LABELS, type Category } from "@/lib/constants";
import { ProductGrid } from "@/components/product/product-grid";
import { ShopToolbar } from "@/components/shop/shop-toolbar";
import { FilterControls } from "@/components/shop/filter-controls";
import { cn } from "@/lib/utils";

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
  const { products, facets } = await getShop(filters);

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
                href={`/shop${buildShopQuery({ category: tab.category, sort: "newest" })}`}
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
      </header>

      <div className="mb-6 border-y border-border/60 py-3">
        <ShopToolbar filters={filters} facets={facets} count={products.length} />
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
            <EmptyState />
          )}
        </div>
      </div>
    </div>
  );
}

function EmptyState() {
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
