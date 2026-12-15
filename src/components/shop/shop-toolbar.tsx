"use client";

import { useRouter, usePathname } from "next/navigation";
import { createContext, useContext, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  buildShopQuery,
  deeperFilterCount,
  type ShopFacets,
  type ShopFilters,
  type SortKey,
} from "@/lib/shop-params";
import { FilterControls } from "@/components/shop/filter-controls";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

const SORT_LABELS: Record<SortKey, string> = {
  newest: "Newest",
  "price-asc": "Price: Low–High",
  "price-desc": "Price: High–Low",
};

export function activeFilterCount(f: ShopFilters): number {
  return (
    (f.brands?.length ?? 0) +
    (f.sizes?.length ?? 0) +
    (f.condition ? 1 : 0) +
    (f.minPrice != null ? 1 : 0) +
    (f.maxPrice != null ? 1 : 0) +
    deeperFilterCount(f)
  );
}

const FiltersVisible = createContext<{ show: boolean; setShow: (v: boolean) => void }>({
  show: true,
  setShow: () => {},
});

/** Holds the desktop "Hide filters" state shared by the toolbar and the layout. */
export function ShopFrame({ children }: { children: React.ReactNode }) {
  const [show, setShow] = useState(true);
  return <FiltersVisible.Provider value={{ show, setShow }}>{children}</FiltersVisible.Provider>;
}

/** Sidebar + results; the sidebar slides away when filters are hidden. */
export function ShopBody({ sidebar, children }: { sidebar: React.ReactNode; children: React.ReactNode }) {
  const { show } = useContext(FiltersVisible);
  return (
    <div className="flex gap-10">
      <aside
        className={cn(
          "hidden shrink-0 transition-[width,opacity] duration-300 lg:block",
          show ? "w-60 opacity-100" : "w-0 overflow-hidden opacity-0",
        )}
        aria-hidden={!show}
      >
        <div className="no-scrollbar sticky top-20 max-h-[calc(100dvh-6rem)] w-60 overflow-y-auto pb-8">{sidebar}</div>
      </aside>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function ShopToolbar({
  filters,
  facets,
  count,
  sort,
}: {
  filters: ShopFilters;
  /** The order the server applied. */
  sort: SortKey;
  facets: ShopFacets;
  count: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { show, setShow } = useContext(FiltersVisible);
  const active = activeFilterCount(filters);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="hidden h-10 items-center gap-2 rounded-full px-3 text-[15px] font-medium text-foreground hover:bg-secondary lg:inline-flex"
      >
        {show ? "Hide filters" : "Show filters"}
        <SlidersHorizontal className="size-4" aria-hidden />
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger className="chip lg:hidden">
          Filter
          {active > 0 && <span className="tabular-nums">({active})</span>}
          <SlidersHorizontal className="size-4" aria-hidden />
        </SheetTrigger>
        <SheetContent
          side="right"
          className="w-full max-w-none gap-0 border-border bg-background data-[side=right]:w-full data-[side=right]:sm:max-w-md"
        >
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <SheetTitle className="text-lg font-medium">Filter</SheetTitle>
          </div>
          <div className="flex-1 overflow-y-auto px-5 pb-6">
            <SortOptions
              value={sort}
              onChange={(s) => router.push(`${pathname}${buildShopQuery({ ...filters, sort: s })}`, { scroll: false })}
            />
            <FilterControls filters={filters} facets={facets} />
          </div>
          <div className="flex gap-3 border-t border-border px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => router.push(`${pathname}${buildShopQuery({ category: filters.category, q: filters.q })}`, { scroll: false })}
              className="btn-pill btn-pill-outline flex-1"
              disabled={active === 0}
            >
              Clear{active > 0 ? ` (${active})` : ""}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="btn-pill flex-1">
              Show {count} {count === 1 ? "result" : "results"}
            </button>
          </div>
        </SheetContent>
      </Sheet>

      <label className="sr-only" htmlFor="sort">
        Sort by
      </label>
      <div className="relative hidden lg:block">
        <select
          id="sort"
          value={sort}
          onChange={(e) =>
            router.push(
              `${pathname}${buildShopQuery({ ...filters, sort: e.target.value as SortKey })}`,
              { scroll: false },
            )
          }
          className="h-10 cursor-pointer appearance-none rounded-full bg-transparent px-3 text-[15px] font-medium text-foreground hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40"
        >
          {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
            <option key={k} value={k} className="bg-background">
              Sort by: {SORT_LABELS[k]}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function SortOptions({ value, onChange }: { value: SortKey; onChange: (s: SortKey) => void }) {
  return (
    <fieldset className="border-b border-border py-4">
      <legend className="sr-only">Sort by</legend>
      <p className="mb-3 text-base font-medium text-foreground">Sort by</p>
      <div className="space-y-2">
        {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
          <label key={k} className="flex cursor-pointer items-center gap-3 text-[15px] text-foreground">
            <input
              type="radio"
              name="sort-mobile"
              checked={value === k}
              onChange={() => onChange(k)}
              className="size-5 accent-[var(--foreground)]"
            />
            {SORT_LABELS[k]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
