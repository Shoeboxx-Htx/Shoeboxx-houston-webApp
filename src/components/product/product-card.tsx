import Link from "next/link";
import { cn } from "@/lib/utils";
import { ProductImage } from "@/components/product/product-image";
import { ConditionBadgeRow } from "@/components/product/condition-badge";
import { ScarcityTag } from "@/components/product/scarcity-tag";
import { Price } from "@/components/product/price";
import {
  type ProductWithUnits,
  availableGrades,
  availableSizes,
  fromPrice,
  hasMultiplePrices,
  isOneOfOne,
  productTitle,
} from "@/lib/domain/product";

export function ProductCard({
  product,
  priority = false,
  className,
}: {
  product: ProductWithUnits;
  priority?: boolean;
  className?: string;
}) {
  const price = fromPrice(product);
  const sizes = availableSizes(product);
  const grades = availableGrades(product);
  const title = product.colorway ?? product.model;

  return (
    <Link
      href={`/product/${product.slug}`}
      className={cn(
        "group relative flex flex-col rounded-xl border border-border/60 bg-card/40 p-2 transition-colors duration-300 hover:border-gold/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
        className,
      )}
    >
      <div className="relative overflow-hidden rounded-lg">
        <ProductImage
          path={product.hero_images?.[0]}
          alt={productTitle(product)}
          brand={product.brand}
          label={product.model}
          priority={priority}
          className="transition-transform duration-500 ease-out group-hover:scale-[1.04]"
        />
        <div className="pointer-events-none absolute inset-0 rounded-lg opacity-0 shadow-[0_20px_40px_-12px_rgba(0,0,0,0.7)] transition-opacity duration-500 group-hover:opacity-100" />
        {isOneOfOne(product) && (
          <ScarcityTag className="absolute left-2 top-2" />
        )}
        {product.featured && (
          <span className="absolute right-2 top-2 rounded-full bg-metallic px-2 py-0.5 font-display text-[10px] uppercase tracking-widest text-black">
            Heat
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 px-1 pb-1 pt-3">
        <div className="min-w-0">
          <p className="truncate font-display text-xs uppercase tracking-[0.15em] text-muted-foreground">
            {product.brand}
          </p>
          <h3 className="mt-0.5 line-clamp-2 text-sm font-medium leading-snug text-foreground">
            {title}
          </h3>
        </div>

        <ConditionBadgeRow grades={grades} />

        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-2 gap-y-1.5 pt-1">
          {price != null && (
            <Price amount={price} from={hasMultiplePrices(product)} metallic size="md" />
          )}
          <SizeAvailability sizes={sizes} />
        </div>
      </div>
    </Link>
  );
}

function SizeAvailability({ sizes }: { sizes: string[] }) {
  if (sizes.length === 0) return null;
  const shown = sizes.slice(0, 3);
  const extra = sizes.length - shown.length;
  return (
    <div className="flex items-center gap-1 text-[11px] tabular-nums text-muted-foreground">
      <span className="sr-only">Available sizes:</span>
      {shown.map((s) => (
        <span
          key={s}
          className="rounded border border-border/70 px-1 py-px leading-none"
        >
          {s.replace(/^M\s/, "")}
        </span>
      ))}
      {extra > 0 && <span className="text-muted-foreground/70">+{extra}</span>}
    </div>
  );
}
