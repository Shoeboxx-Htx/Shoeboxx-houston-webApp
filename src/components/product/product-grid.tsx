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
        "grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 sm:gap-y-10 md:grid-cols-3",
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

/** Horizontal snap rail (swipe on phones, scroll on desktop). */
export function ProductRail({ products }: { products: ProductWithUnits[] }) {
  return (
    <Stagger className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:scroll-px-6 sm:gap-4 sm:px-6 lg:-mx-10 lg:scroll-px-10 lg:px-10">
      {products.map((p, i) => (
        <StaggerItem
          key={p.id}
          className="w-[64vw] shrink-0 snap-start sm:w-[38vw] md:w-[30vw] lg:w-[23%]"
        >
          <ProductCard product={p} priority={i < 4} />
        </StaggerItem>
      ))}
    </Stagger>
  );
}
