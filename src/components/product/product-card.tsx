import Link from "next/link";
import { cn } from "@/lib/utils";
import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/product/price";
import { isUsedGrade } from "@/lib/constants";
import {
  type ProductWithUnits,
  availableGrades,
  availableSizes,
  fromPrice,
  hasMultiplePrices,
  isOneOfOne,
  productName,
  productTitle,
} from "@/lib/domain/product";

const JUST_IN_DAYS = 7;

/**
 * Product tile: the photo does the work. Below it, one quiet status line
 * (1 of 1 / Just in), the name, the colorway, condition and size count, then
 * the price. No borders, no badges on the photo.
 */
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
  const status = statusLine(product);
  const name = productName(product);

  return (
    <Link
      href={`/product/${product.slug}`}
      className={cn(
        "group flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold",
        className,
      )}
    >
      <div className="overflow-hidden rounded-md">
        <ProductImage
          path={product.hero_images?.[0]}
          alt={productTitle(product)}
          brand={product.brand}
          label={product.model}
          priority={priority}
          className="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </div>

      <div className="flex flex-1 flex-col pt-3">
        {status && <p className="text-[13px] font-medium text-gold">{status}</p>}
        <h3 className="line-clamp-2 text-[15px] font-medium leading-snug text-foreground">{name}</h3>
        {product.colorway && (
          <p className="line-clamp-1 text-[15px] leading-snug text-muted-foreground">{product.colorway}</p>
        )}
        <p className="text-[15px] leading-snug text-muted-foreground">
          {conditionLabel(product)}
          {sizes.length > 1 && ` · ${sizes.length} sizes`}
          {sizes.length === 1 && product.category !== "accessories" && ` · Size ${sizes[0].replace(/^M\s/, "")}`}
        </p>
        {price != null && (
          <div className="mt-2">
            <Price amount={price} from={hasMultiplePrices(product)} size="md" />
          </div>
        )}
      </div>
    </Link>
  );
}

function statusLine(p: ProductWithUnits): string | null {
  if (isOneOfOne(p)) return "1 of 1";
  if (Date.now() - +new Date(p.created_at) < JUST_IN_DAYS * 86_400_000) return "Just in";
  if (p.featured) return "Staff pick";
  return null;
}

function conditionLabel(p: ProductWithUnits): string {
  const grades = availableGrades(p);
  const used = grades.filter(isUsedGrade);
  if (!used.length) return "New";
  if (used.length === grades.length) return used.length === 1 ? `Used · ${used[0]}` : "Used";
  return "New & used";
}
