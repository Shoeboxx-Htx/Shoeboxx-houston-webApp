"use client";

import Link from "next/link";

export default function StorefrontError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-4 py-28 text-center">
      <p className="font-display text-5xl uppercase leading-none text-metallic">
        Knot in the lace
      </p>
      <p className="mt-4 max-w-sm text-muted-foreground">
        Something tripped up on our end. Give it another shot — if it keeps
        happening, hit us on Instagram and we&rsquo;ll sort it.
      </p>
      <div className="mt-8 flex gap-3">
        <button
          onClick={reset}
          className="rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black hover:opacity-90"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-md border border-border px-6 py-3 font-display text-sm uppercase tracking-widest text-foreground hover:border-gold/50"
        >
          Home
        </Link>
      </div>
    </div>
  );
}
