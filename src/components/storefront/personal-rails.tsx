"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ProductRail } from "@/components/product/product-grid";
import type { ForYouPayload } from "@/app/api/for-you/route";

/**
 * "New in your size" and "Picked for you" on the home page. Loaded after the
 * page so the page stays static; renders nothing for shoppers we don't know.
 */
export function PersonalRails() {
  const [data, setData] = useState<ForYouPayload | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/for-you", { credentials: "same-origin" })
      .then((r) => (r.ok ? (r.json() as Promise<ForYouPayload>) : null))
      .then((d) => {
        if (live) setData(d);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  if (!data || (!data.fresh.length && !data.picked.length)) return null;
  const sizeLabel = data.sizes.slice(0, 3).join(", ") + (data.sizes.length > 3 ? " and more" : "");

  return (
    <>
      {data.fresh.length > 0 && (
        <Rail title="New in your size" subtitle={`This week, in ${sizeLabel}`}>
          <ProductRail products={data.fresh} />
        </Rail>
      )}
      {data.picked.length > 0 && (
        <Rail title="Picked for you" subtitle="From the brands and styles you look at">
          <ProductRail products={data.picked} />
        </Rail>
      )}
    </>
  );
}

function Rail({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl uppercase leading-none text-foreground sm:text-4xl">{title}</h2>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {subtitle} ·{" "}
            <Link href="/account#personalization" className="underline underline-offset-2 hover:text-foreground">
              why
            </Link>
          </p>
        </div>
        <Link
          href="/shop"
          className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-gold"
        >
          View all
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      {children}
    </section>
  );
}
