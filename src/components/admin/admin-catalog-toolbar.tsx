"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";

const FILTERS = [
  { key: "all", label: "All" },
  { key: "live", label: "Live" },
  { key: "draft", label: "Draft" },
  { key: "soldout", label: "Sold out" },
  { key: "archived", label: "Archived" },
];

export function AdminCatalogToolbar({
  counts,
  facets,
}: {
  counts: Record<string, number>;
  facets: { brands: string[]; sizes: string[] };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const activeFilter = params.get("filter") ?? "all";
  const activeCondition = params.get("condition") ?? "";
  const activeBrand = params.get("brand") ?? "";
  const activeSize = params.get("size") ?? "";
  const [q, setQ] = useState(params.get("q") ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params.toString());
    if (value && value !== "all") next.set(key, value);
    else next.delete(key);
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const onSearch = (value: string) => {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setParam("q", value.trim()), 300);
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search brand, model, colorway…"
          className="w-full rounded-md border border-input bg-background py-2.5 pl-9 pr-3 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setParam("filter", f.key)}
            className={cn(
              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
              activeFilter === f.key
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}
            {counts[f.key] != null && (
              <span className="ml-1.5 tabular-nums opacity-70">{counts[f.key]}</span>
            )}
          </button>
        ))}
      </div>

      {/* In-stock filters: condition, brand, size */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex overflow-hidden rounded-md border border-border">
          {[
            ["", "All"],
            ["new", "New"],
            ["used", "Used"],
          ].map(([val, label]) => (
            <button
              key={label}
              type="button"
              onClick={() => setParam("condition", val)}
              className={cn(
                "px-3 py-1.5 text-xs font-medium transition-colors",
                activeCondition === val
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <select
          value={activeBrand}
          onChange={(e) => setParam("brand", e.target.value)}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label="Brand"
        >
          <option value="">All brands</option>
          {facets.brands.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>

        <select
          value={activeSize}
          onChange={(e) => setParam("size", e.target.value)}
          className="rounded-md border border-border bg-background px-2.5 py-1.5 text-xs tabular-nums focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label="Size in stock"
        >
          <option value="">All sizes</option>
          {facets.sizes.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        {(activeCondition || activeBrand || activeSize) && (
          <button
            type="button"
            onClick={() => {
              const next = new URLSearchParams(params.toString());
              next.delete("condition");
              next.delete("brand");
              next.delete("size");
              router.replace(`${pathname}?${next.toString()}`, { scroll: false });
            }}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
