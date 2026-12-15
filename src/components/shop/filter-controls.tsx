"use client";

import { useRouter, usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { GRADE_LABELS, buildShopQuery, deeperFilterCount, type ShopFacets, type ShopFilters } from "@/lib/shop-params";
import type { Cut } from "@/lib/taste/attributes";
import { normalizeSize } from "@/lib/sizes";
import type { ConditionGrade } from "@/lib/constants";

const CUT_LABELS: Record<Cut, string> = { high: "High top", mid: "Mid top", low: "Low top" };

/** Swatches for the color families the taste model knows (attributes.ts). */
const SWATCH: Record<string, string> = {
  black: "#111",
  white: "#fafafa",
  grey: "#8a8a8a",
  cream: "#efe6cf",
  earth: "#8b6a4a",
  red: "#d0312d",
  orange: "#f07c22",
  yellow: "#f4cf3a",
  green: "#3f8a4a",
  blue: "#2f5fd0",
  purple: "#7b4bc4",
  pink: "#f08bb4",
  metallic: "linear-gradient(135deg,#f3e3a6,#b8913c 50%,#e9e9e9)",
  multi: "conic-gradient(#d0312d,#f4cf3a,#3f8a4a,#2f5fd0,#7b4bc4,#d0312d)",
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type ListKey = "brands" | "sizes" | "grades" | "cuts" | "models" | "colors" | "materials" | "collabs" | "styles";

/**
 * Shop filters, quiet by default: the everyday ones (size, just in / below
 * retail, condition, brand, price) up top, and "More filters" (height, model,
 * color, collab, style, material) folded
 * away until someone wants to get specific. Every change updates the URL, so
 * any filtered view can be shared.
 */
export function FilterControls({
  filters,
  facets,
}: {
  filters: ShopFilters;
  facets: ShopFacets;
}) {
  const router = useRouter();
  const pathname = usePathname();

  const push = useCallback(
    (next: ShopFilters) => {
      router.push(`${pathname}${buildShopQuery(next)}`, { scroll: false });
    },
    [router, pathname],
  );

  const patch = (p: Partial<ShopFilters>) => push({ ...filters, ...p });

  const sizeOn = (s: string) => !!filters.sizes?.some((x) => normalizeSize(x) === normalizeSize(s));

  const toggle = (key: ListKey, value: string) => {
    if (key === "sizes" && sizeOn(value)) {
      patch({ sizes: filters.sizes?.filter((x) => normalizeSize(x) !== normalizeSize(value)) });
      return;
    }
    const set = new Set<string>(filters[key] ?? []);
    if (set.has(value)) set.delete(value);
    else set.add(value);
    patch({ [key]: [...set] } as Partial<ShopFilters>);
  };

  const deeper = deeperFilterCount(filters);
  const hasDeeper =
    facets.cuts.length > 0 ||
    facets.models.length > 1 ||
    facets.colors.length > 1 ||
    facets.materials.length > 0 ||
    facets.collabs.length > 0 ||
    facets.styles.length > 0;

  return (
    <div className="divide-y divide-border border-b border-border">
      {facets.sizes.length > 0 && (
        <Group label="Size" count={filters.sizes?.length} defaultOpen>
          <div className="grid grid-cols-4 gap-1.5">
            {facets.sizes.map((s) => {
              const on = sizeOn(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle("sizes", s)}
                  className={cn(
                    "h-10 rounded-md text-sm tabular-nums transition-colors",
                    on
                      ? "bg-foreground text-background"
                      : "bg-secondary text-foreground hover:bg-accent",
                  )}
                >
                  {s.replace(/^M\s/, "")}
                </button>
              );
            })}
          </div>
        </Group>
      )}

      {(facets.justIn > 0 || facets.belowRetail > 0 || filters.justIn || filters.belowRetail) && (
        <Group label="Show only" count={(filters.justIn ? 1 : 0) + (filters.belowRetail ? 1 : 0)} defaultOpen>
          <Options
            options={[
              ...(facets.justIn > 0 || filters.justIn ? [["justIn", "Just in (last 2 weeks)"] as const] : []),
              ...(facets.belowRetail > 0 || filters.belowRetail ? [["belowRetail", "Below retail price"] as const] : []),
            ]}
            isOn={(v) => !!filters[v as "justIn" | "belowRetail"]}
            onToggle={(v) => {
              const k = v as "justIn" | "belowRetail";
              patch({ [k]: filters[k] ? undefined : true });
            }}
          />
        </Group>
      )}

      {facets.grades.length > 0 && (
        <Group label="Condition" count={filters.grades?.length} defaultOpen>
          <Options
            options={facets.grades.map((g) => [g, GRADE_LABELS[g]])}
            isOn={(v) => !!filters.grades?.includes(v as ConditionGrade)}
            onToggle={(v) => toggle("grades", v)}
          />
        </Group>
      )}

      {facets.brands.length > 1 && (
        <Group label="Brand" count={filters.brands?.length} defaultOpen={!!filters.brands?.length}>
          <Options
            options={facets.brands.map((b) => [b, b])}
            isOn={(v) => !!filters.brands?.includes(v)}
            onToggle={(v) => toggle("brands", v)}
          />
        </Group>
      )}

      <Group
        label="Price"
        count={(filters.minPrice != null ? 1 : 0) + (filters.maxPrice != null ? 1 : 0)}
        defaultOpen={filters.minPrice != null || filters.maxPrice != null}
      >
        <PriceRange
          key={`${filters.minPrice ?? ""}-${filters.maxPrice ?? ""}`}
          min={filters.minPrice}
          max={filters.maxPrice}
          bounds={facets.priceRange}
          onChange={(min, max) => patch({ minPrice: min, maxPrice: max })}
        />
      </Group>

      {hasDeeper && (
        <MoreFilters count={deeper}>
          {facets.cuts.length > 0 && (
            <Group label="Height" count={filters.cuts?.length} defaultOpen nested>
              <Options
                options={facets.cuts.map((c) => [c, CUT_LABELS[c]])}
                isOn={(v) => !!filters.cuts?.includes(v as Cut)}
                onToggle={(v) => toggle("cuts", v)}
              />
            </Group>
          )}
          {facets.models.length > 1 && (
            <Group label="Model" count={filters.models?.length} defaultOpen={!!filters.models?.length} nested>
              <Options
                options={facets.models.map((m) => [m, m])}
                isOn={(v) => !!filters.models?.includes(v)}
                onToggle={(v) => toggle("models", v)}
              />
            </Group>
          )}
          {facets.colors.length > 1 && (
            <Group label="Color" count={filters.colors?.length} defaultOpen={!!filters.colors?.length} nested>
              <div className="grid grid-cols-3 gap-x-2 gap-y-3">
                {facets.colors.map((c) => {
                  const on = !!filters.colors?.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle("colors", c)}
                      className="flex flex-col items-center gap-1.5 text-xs text-foreground"
                    >
                      <span
                        className={cn(
                          "relative inline-flex size-7 items-center justify-center rounded-full ring-1 ring-white/15",
                          on && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
                        )}
                        style={{ background: SWATCH[c] ?? "#777" }}
                      >
                        {on && (
                          <Check
                            className={cn("size-3.5", ["white", "cream", "yellow"].includes(c) ? "text-black" : "text-white")}
                            aria-hidden
                          />
                        )}
                      </span>
                      {c === "earth" ? "Brown / tan" : cap(c)}
                    </button>
                  );
                })}
              </div>
            </Group>
          )}
          {facets.collabs.length > 0 && (
            <Group label="Collab" count={filters.collabs?.length} defaultOpen={!!filters.collabs?.length} nested>
              <Options
                options={facets.collabs.map((c) => [c, c])}
                isOn={(v) => !!filters.collabs?.includes(v)}
                onToggle={(v) => toggle("collabs", v)}
              />
            </Group>
          )}
          {facets.styles.length > 0 && (
            <Group label="Style" count={filters.styles?.length} defaultOpen={!!filters.styles?.length} nested>
              <Options
                options={facets.styles.map((st) => [st, cap(st)])}
                isOn={(v) => !!filters.styles?.includes(v)}
                onToggle={(v) => toggle("styles", v)}
              />
            </Group>
          )}
          {facets.materials.length > 0 && (
            <Group label="Material" count={filters.materials?.length} defaultOpen={!!filters.materials?.length} nested>
              <Options
                options={facets.materials.map((m) => [m, cap(m)])}
                isOn={(v) => !!filters.materials?.includes(v)}
                onToggle={(v) => toggle("materials", v)}
              />
            </Group>
          )}
        </MoreFilters>
      )}
    </div>
  );
}

function Group({
  label,
  count = 0,
  defaultOpen = false,
  nested = false,
  children,
}: {
  label: string;
  count?: number;
  defaultOpen?: boolean;
  nested?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen || count > 0);
  return (
    <div className="py-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          "flex w-full items-center justify-between py-3 text-left font-medium text-foreground",
          nested ? "text-[15px]" : "text-base",
        )}
      >
        <span>
          {label}
          {count > 0 && <span className="ml-1.5 text-muted-foreground tabular-nums">({count})</span>}
        </span>
        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && <div className="pb-4">{children}</div>}
    </div>
  );
}

function MoreFilters({ count, children }: { count: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(count > 0);
  return (
    <div className="py-1">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between py-3 text-left text-base font-medium text-foreground"
      >
        <span>
          More filters
          {count > 0 && <span className="ml-1.5 text-muted-foreground tabular-nums">({count})</span>}
        </span>
        <span className="text-sm font-normal text-muted-foreground">{open ? "Less" : "Height, model, color, collab…"}</span>
      </button>
      {open && <div className="divide-y divide-border/60 border-t border-border/60 pl-3">{children}</div>}
    </div>
  );
}

function Options({
  options,
  isOn,
  onToggle,
}: {
  options: (readonly [string, string])[];
  isOn: (value: string) => boolean;
  onToggle: (value: string) => void;
}) {
  return (
    <ul className="space-y-0.5">
      {options.map(([value, label]) => {
        const on = isOn(value);
        return (
          <li key={value}>
            <button
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => onToggle(value)}
              className="flex w-full items-center gap-3 py-1.5 text-left text-[15px] text-foreground"
            >
              <span
                className={cn(
                  "inline-flex size-5 shrink-0 items-center justify-center rounded border transition-colors",
                  on ? "border-foreground bg-foreground text-background" : "border-muted-foreground/60",
                )}
              >
                {on && <Check className="size-3.5" aria-hidden />}
              </span>
              {label}
            </button>
          </li>
        );
      })}
    </ul>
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

  const field =
    "w-full rounded-md bg-secondary px-3 py-2 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40";

  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        inputMode="numeric"
        value={lo}
        min={0}
        placeholder={`$${bounds[0]}`}
        onChange={(e) => { setLo(e.target.value); commit(e.target.value, hi); }}
        className={field}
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
        className={field}
        aria-label="Maximum price"
      />
    </div>
  );
}
