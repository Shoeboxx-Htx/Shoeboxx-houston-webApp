"use client";

import Link from "next/link";
import { productTitle } from "@/lib/domain/product";
import type { ProductWithUnits } from "@/lib/domain/product";
import { sizeSortKey } from "@/lib/domain/product";
import { HuntJoinForm } from "@/components/hunt/hunt-join";
import { APPAREL_SIZE_RUN, SNEAKER_SIZE_RUN } from "@/lib/sizes";

export function SoldState({ product }: { product: ProductWithUnits }) {
  const seen = product.units.map((u) => u.size);
  const run: readonly string[] =
    product.category === "sneakers" ? SNEAKER_SIZE_RUN : product.category === "apparel" ? APPAREL_SIZE_RUN : [];
  const sizes = [...new Set([...run, ...seen])].sort((a, b) => sizeSortKey(a) - sizeSortKey(b));
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center px-4 py-20 text-center sm:py-28">
      <div
        className="mb-8 select-none rounded-lg border-4 border-gold/70 px-6 py-2 font-display text-4xl uppercase tracking-widest text-gold/80 [animation:stamp-in_0.5s_cubic-bezier(0.2,0.8,0.2,1)_both]"
        style={{ transform: "rotate(-12deg)" }}
      >
        Sold
      </div>

      <p className="font-display text-sm uppercase tracking-[0.2em] text-muted-foreground">
        {product.brand}
      </p>
      <h1 className="mt-1 font-display text-2xl uppercase leading-tight text-foreground sm:text-3xl">
        {product.colorway ?? product.model}
      </h1>
      <p className="mt-4 max-w-md text-muted-foreground">
        This one found a home. Our inventory is one-of-one — but pairs come back.
        Join the Hunt List with your size. If it lands again, you get a private link before it goes public.
      </p>

      <HuntJoinForm
        className="mt-8 w-full max-w-md"
        productId={product.id}
        sizes={sizes}
        source="sold_page"
      />

      <Link
        href="/shop"
        className="mt-10 font-display text-sm uppercase tracking-widest text-muted-foreground underline-offset-4 hover:text-gold hover:underline"
      >
        Browse what&rsquo;s in stock
      </Link>

      <p className="mt-2 text-xs text-muted-foreground">
        Looking for &ldquo;{productTitle(product)}&rdquo;
      </p>
    </div>
  );
}
