import { cn } from "@/lib/utils";
import { ProductCard } from "@/components/product/product-card";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import type { ProductWithUnits } from "@/lib/domain/product";

export function ProductGrid({
  products,
  className,
  priorityCount = 4,
}: {
  products: ProductWithUnits[];
  className?: string;
  priorityCount?: number;
}) {
  return (
    <Stagger
      className={cn(
        "grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4",
        className,
      )}
    >
      {products.map((p, i) => (
        <StaggerItem key={p.id}>
          <ProductCard product={p} priority={i < priorityCount} />
        </StaggerItem>
      ))}
    </Stagger>
  );
}

/** Horizontal snap rail for home sections on small screens; grid on larger. */
export function ProductRail({ products }: { products: ProductWithUnits[] }) {
  return (
    <Stagger className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:overflow-visible sm:px-0 lg:grid-cols-4">
      {products.map((p, i) => (
        <StaggerItem
          key={p.id}
          className="w-[60vw] shrink-0 snap-start sm:w-auto"
        >
          <ProductCard product={p} priority={i < 4} />
        </StaggerItem>
      ))}
    </Stagger>
  );
}
