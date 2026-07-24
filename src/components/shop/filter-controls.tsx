"use client";

import { useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { buildShopQuery } from "@/lib/shop-params";
import type { ShopFilters } from "@/lib/queries/products";

interface Facets {
  brands: string[];
  sizes: string[];
  priceRange: [number, number];
}

export function FilterControls({
  filters,
  facets,
  onNavigate,
}: {
  filters: ShopFilters;
  facets: Facets;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const push = useCallback(
    (next: ShopFilters) => {
      router.push(`${pathname}${buildShopQuery(next)}`, { scroll: false });
      onNavigate?.();
    },
    [router, pathname, onNavigate],
  );

  const patch = (p: Partial<ShopFilters>) => push({ ...filters, ...p });

  const toggle = (key: "brands" | "sizes", value: string) => {
    const set = new Set(filters[key] ?? []);
    if (set.has(value)) set.delete(value);
    else set.add(value);
    patch({ [key]: [...set] } as Partial<ShopFilters>);
  };

  return (
    <div className="space-y-7">
      <Group label="Condition">
        <div className="flex gap-2">
          {(
            [
              ["All", undefined],
              ["Deadstock", "ds"],
              ["Used", "used"],
            ] as const
          ).map(([label, val]) => (
            <button
              key={label}
              type="button"
              onClick={() => patch({ condition: val })}
              className={cn(
                "rounded-md border px-3 py-1.5 text-xs font-medium uppercase tracking-wide transition-colors",
                filters.condition === val
                  ? "border-gold/50 bg-gold/10 text-gold"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </Group>

      {facets.brands.length > 0 && (
        <Group label="Brand">
          <div className="space-y-1.5">
            {facets.brands.map((b) => {
              const on = filters.brands?.includes(b);
              return (
                <label
                  key={b}
                  className="flex cursor-pointer items-center gap-2.5 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={!!on}
                    onChange={() => toggle("brands", b)}
                    className="size-4 accent-[var(--gold)]"
                  />
                  <span className={on ? "text-foreground" : "text-muted-foreground"}>
                    {b}
                  </span>
                </label>
              );
            })}
          </div>
        </Group>
      )}

      {facets.sizes.length > 0 && (
        <Group label="Size">
          <div className="flex flex-wrap gap-1.5">
            {facets.sizes.map((s) => {
              const on = filters.sizes?.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => toggle("sizes", s)}
                  className={cn(
                    "min-w-9 rounded-md border px-2 py-1 text-xs tabular-nums transition-colors",
                    on
                      ? "border-gold/50 bg-gold/10 text-gold"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {s.replace(/^M\s/, "")}
                </button>
              );
            })}
          </div>
        </Group>
      )}

      <Group label="Price">
        <PriceRange
          key={`${filters.minPrice ?? ""}-${filters.maxPrice ?? ""}`}
          min={filters.minPrice}
          max={filters.maxPrice}
          bounds={facets.priceRange}
          onChange={(min, max) => patch({ minPrice: min, maxPrice: max })}
        />
      </Group>

      <button
        type="button"
        onClick={() => push({ category: filters.category, sort: "newest" })}
        className="text-xs font-medium uppercase tracking-wider text-muted-foreground underline-offset-4 hover:text-gold hover:underline"
      >
        Clear filters
      </button>
    </div>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-3 font-display text-xs uppercase tracking-widest text-foreground">
        {label}
      </h3>
      {children}
    </div>
  );
}

function PriceRange({
  min,
  max,
  bounds,
  onChange,
}: {
  min?: number;
  max?: number;
  bounds: [number, number];
  onChange: (min?: number, max?: number) => void;
}) {
  const [lo, setLo] = useState(min?.toString() ?? "");
  const [hi, setHi] = useState(max?.toString() ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const commit = (loVal: string, hiVal: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const l = Number(loVal);
      const h = Number(hiVal);
      onChange(
        loVal && Number.isFinite(l) ? l : undefined,
        hiVal && Number.isFinite(h) ? h : undefined,
      );
    }, 450);
  };

  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        inputMode="numeric"
        value={lo}
        min={0}
        placeholder={`$${bounds[0]}`}
        onChange={(e) => { setLo(e.target.value); commit(e.target.value, hi); }}
        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm tabular-nums focus-visible:border-gold focus-visible:outline-none"
        aria-label="Minimum price"
      />
      <span className="text-muted-foreground">–</span>
      <input
        type="number"
        inputMode="numeric"
        value={hi}
        min={0}
        placeholder={`$${bounds[1]}`}
        onChange={(e) => { setHi(e.target.value); commit(lo, e.target.value); }}
        className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm tabular-nums focus-visible:border-gold focus-visible:outline-none"
        aria-label="Maximum price"
      />
    </div>
  );
}
