"use client";

import { useRouter, usePathname } from "next/navigation";
import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { buildShopQuery } from "@/lib/shop-params";
import type { ShopFilters, SortKey } from "@/lib/queries/products";
import { FilterControls } from "@/components/shop/filter-controls";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const SORT_LABELS: Record<SortKey, string> = {
  "for-you": "For you",
  newest: "Newest",
  "price-asc": "Price: Low–High",
  "price-desc": "Price: High–Low",
};

export function ShopToolbar({
  filters,
  facets,
  count,
  sort,
  forYou = false,
}: {
  filters: ShopFilters;
  /** The order the server applied. */
  sort: SortKey;
  /** Offer "For you" (we know their sizes or taste). */
  forYou?: boolean;
  facets: { brands: string[]; sizes: string[]; priceRange: [number, number] };
  count: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const activeCount =
    (filters.brands?.length ?? 0) +
    (filters.sizes?.length ?? 0) +
    (filters.condition ? 1 : 0) +
    (filters.minPrice != null ? 1 : 0) +
    (filters.maxPrice != null ? 1 : 0);

  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        <span className="tabular-nums text-foreground">{count}</span>{" "}
        {count === 1 ? "item" : "items"}
      </p>

      <div className="flex min-w-0 items-center gap-2">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger className="inline-flex h-10 shrink-0 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium uppercase tracking-wide text-foreground hover:border-gold/40 lg:hidden">
            <SlidersHorizontal className="size-4" />
            Filters
            {activeCount > 0 && (
              <span className="rounded-full bg-gold px-1.5 text-[10px] font-bold text-black tabular-nums">
                {activeCount}
              </span>
            )}
          </SheetTrigger>
          <SheetContent side="left" className="w-[min(20rem,88vw)] overflow-y-auto border-border bg-background">
            <SheetHeader>
              <SheetTitle className="font-display uppercase tracking-widest">
                Filters
              </SheetTitle>
            </SheetHeader>
            <div className="px-4 pb-8">
              <FilterControls
                filters={filters}
                facets={facets}
                onNavigate={() => setOpen(false)}
              />
            </div>
          </SheetContent>
        </Sheet>

        <label className="sr-only" htmlFor="sort">
          Sort
        </label>
        <select
          id="sort"
          value={sort}
          onChange={(e) =>
            router.push(
              `${pathname}${buildShopQuery({ ...filters, sort: e.target.value as SortKey })}`,
              { scroll: false },
            )
          }
          className="h-10 min-w-0 max-w-44 rounded-md border border-border bg-background px-3 text-sm text-foreground focus-visible:border-gold focus-visible:outline-none"
        >
          {Object.entries(SORT_LABELS)
            .filter(([k]) => forYou || k !== "for-you")
            .map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
