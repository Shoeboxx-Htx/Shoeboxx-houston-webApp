"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { joinWaitlistAction } from "@/lib/actions/waitlist";
import type { ActionState } from "@/lib/actions/subscribe";
import { productTitle } from "@/lib/domain/product";
import type { ProductWithUnits } from "@/lib/domain/product";
import { sizeSortKey } from "@/lib/domain/product";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="shrink-0 rounded-md bg-metallic px-5 py-2.5 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "…" : "Notify me"}
    </button>
  );
}

export function SoldState({ product }: { product: ProductWithUnits }) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(
    joinWaitlistAction,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const sizes = [...new Set(product.units.map((u) => u.size))].sort(
    (a, b) => sizeSortKey(a) - sizeSortKey(b),
  );

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message);
      formRef.current?.reset();
    } else {
      toast.error(state.message);
    }
  }, [state]);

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
        Drop your size and we&rsquo;ll hit you first if it lands again.
      </p>

      <form
        ref={formRef}
        action={formAction}
        className="mt-8 w-full max-w-md space-y-3 text-left"
      >
        <input type="hidden" name="productId" value={product.id} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <select
            name="size"
            defaultValue=""
            aria-label="Size"
            className="rounded-md border border-input bg-background px-3 py-2.5 text-sm text-foreground focus-visible:border-gold focus-visible:outline-none"
          >
            <option value="">Any size</option>
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@email.com"
            aria-label="Email"
            className="min-w-0 flex-1 rounded-md border border-input bg-background px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none"
          />
          <Submit />
        </div>
      </form>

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
