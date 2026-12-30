"use client";

import Link from "next/link";
import { useTransition } from "react";
import { Star } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ProductImage } from "@/components/product/product-image";
import { setProductStatus, setProductFeatured } from "@/lib/actions/admin-products";
import type { AdminProductSummary } from "@/lib/queries/admin";
import { PRODUCT_STATUSES } from "@/lib/constants";
import { pairName } from "@/lib/product-name";

export function AdminProductCard({ product }: { product: AdminProductSummary }) {
  const [isPending, startTransition] = useTransition();
  const { counts } = product;
  const soldOut = counts.available === 0 && product.status === "live";

  const changeStatus = (status: string) =>
    startTransition(async () => {
      const res = await setProductStatus(product.id, status);
      if (!res.ok) toast.error(res.message ?? "Failed to update.");
      else toast.success(`${product.model} → ${status}`);
    });

  const toggleStaffPick = () =>
    startTransition(async () => {
      const res = await setProductFeatured(product.id, !product.featured);
      if (!res.ok) toast.error(res.message ?? "Failed to update.");
    });

  return (
    <div
      className={cn(
        "flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow hover:shadow-md",
        isPending && "opacity-60",
      )}
    >
      <Link href={`/admin/products/${product.id}`} className="relative block">
        <ProductImage
          path={product.hero_images?.[0]}
          alt={pairName(product)}
          brand={product.brand}
          label={product.model}
          sizes="(max-width: 640px) 50vw, 240px"
        />
        <div className="absolute left-2 top-2 flex gap-1">
          <StatusBadge status={product.status} soldOut={soldOut} />
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            toggleStaffPick();
          }}
          aria-label={product.featured ? "Remove from staff picks" : "Add to staff picks"}
          title={product.featured ? "Staff pick (shows on the home page)" : "Make it a staff pick"}
          className={cn(
            "absolute right-2 top-2 rounded-full p-1.5 backdrop-blur-sm transition-colors",
            product.featured
              ? "bg-gold/90 text-black"
              : "bg-black/40 text-white hover:bg-black/60",
          )}
        >
          <Star className={cn("size-4", product.featured && "fill-current")} />
        </button>
      </Link>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <Link href={`/admin/products/${product.id}`} className="min-w-0">
          <p className="truncate text-[11px] uppercase tracking-wider text-muted-foreground">
            {product.brand}
          </p>
          <h3 className="truncate text-sm font-medium text-foreground">
            {product.colorway ?? product.model}
          </h3>
        </Link>

        <p className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">
            {counts.available}
          </span>{" "}
          available
          {counts.reserved > 0 && ` · ${counts.reserved} held`}
          {counts.sold > 0 && ` · ${counts.sold} sold`}
        </p>

        <div className="mt-auto flex items-center gap-2 pt-1">
          <select
            value={product.status}
            disabled={isPending}
            onChange={(e) => changeStatus(e.target.value)}
            className="flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-xs capitalize focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            aria-label="Visibility"
          >
            {PRODUCT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status, soldOut }: { status: string; soldOut: boolean }) {
  const label = soldOut ? "Sold out" : status;
  const cls =
    soldOut || status === "archived"
      ? "bg-muted text-muted-foreground"
      : status === "live"
        ? "bg-green-600/90 text-white"
        : "bg-amber-500/90 text-black"; // draft
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide capitalize backdrop-blur-sm",
        cls,
      )}
    >
      {label}
    </span>
  );
}
