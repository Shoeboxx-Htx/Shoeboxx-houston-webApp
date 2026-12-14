"use client";

import { useState } from "react";
import { Bell } from "lucide-react";
import { HuntJoinForm } from "@/components/hunt/hunt-join";
import { APPAREL_SIZE_RUN, SNEAKER_SIZE_RUN, normalizeSize } from "@/lib/sizes";
import type { Category } from "@/lib/constants";
import { cn } from "@/lib/utils";

/**
 * The full size run under the in-stock options: sizes we don't have are
 * outlined with a bell, and one tap starts a Hunt List entry for that size.
 */
export function SizeRunHunt({
  productId,
  category,
  inStockSizes,
}: {
  productId: string;
  category: Category;
  inStockSizes: string[];
}) {
  const [picked, setPicked] = useState<string | null>(null);
  const run: readonly string[] =
    category === "sneakers" ? SNEAKER_SIZE_RUN : category === "apparel" ? APPAREL_SIZE_RUN : [];
  const have = new Set(inStockSizes.map(normalizeSize));
  const missing = run.filter((s) => !have.has(normalizeSize(s)));

  return (
    <div className="mt-6 rounded-xl border border-border/60 p-4">
      <p className="font-display text-xs uppercase tracking-widest text-foreground">Not your size?</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {missing.length > 0
          ? "Tap your size to join the Hunt List. If one comes in, you get first dibs before it goes public."
          : "Join the Hunt List and we'll give you first dibs on the next pair."}
      </p>
      {missing.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {missing.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={picked === s}
              onClick={() => setPicked(picked === s ? null : s)}
              className={cn(
                "inline-flex min-w-12 items-center justify-center gap-1 rounded-md border border-dashed px-2 py-1.5 text-sm tabular-nums transition-colors",
                picked === s ? "border-gold text-gold" : "border-border text-muted-foreground hover:border-gold/50 hover:text-foreground",
              )}
            >
              <Bell className="size-3" /> {s}
            </button>
          ))}
        </div>
      )}
      {(picked || missing.length === 0) && (
        <HuntJoinForm
          key={picked ?? "any"}
          className="mt-4"
          productId={productId}
          size={picked ?? undefined}
          source="product_page"
        />
      )}
    </div>
  );
}
