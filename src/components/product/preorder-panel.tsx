"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { createPreorderCheckoutAction } from "@/lib/actions/preorder";

export function PreorderPanel({
  releaseId,
  sizes,
  price,
}: {
  releaseId: string;
  sizes: string[];
  price: number;
}) {
  const [size, setSize] = useState<string | null>(sizes.length === 1 ? sizes[0] : null);
  const [isPending, startTransition] = useTransition();

  const onPreorder = () => {
    if (!size) {
      toast.error("Pick a size first.");
      return;
    }
    startTransition(async () => {
      const res = await createPreorderCheckoutAction({ releaseId, size });
      if (res.ok) window.location.href = res.url;
      else toast.error(res.error);
    });
  };

  return (
    <div>
      <h2 className="mb-3 font-display text-sm uppercase tracking-widest text-foreground">
        Select size
      </h2>
      <div className="flex flex-wrap gap-2">
        {sizes.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSize(s)}
            aria-pressed={size === s}
            className={cn(
              "min-w-14 rounded-lg border px-3 py-2 text-sm font-medium tabular-nums transition-colors",
              size === s
                ? "border-gold bg-gold/10 text-gold"
                : "border-border text-foreground hover:border-gold/40",
            )}
          >
            {s}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onPreorder}
        disabled={isPending}
        className="mt-6 w-full rounded-lg bg-metallic px-6 py-4 font-display text-base uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {isPending
          ? "Taking you to checkout…"
          : `Pre-order — $${price.toLocaleString()}`}
      </button>
      <p className="mt-3 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">
        Pay in full · In-store pickup · All sales final
      </p>
    </div>
  );
}
