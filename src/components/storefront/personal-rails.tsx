"use client";

import { useEffect, useState } from "react";
import { ProductRail } from "@/components/product/product-grid";
import { RailSection } from "@/components/storefront/rail-section";
import { buildShopQuery } from "@/lib/shop-params";
import type { ForYouPayload } from "@/app/api/for-you/route";

/**
 * The home page's personal rows: "New in your size" (only from sizes the
 * shopper told us) and, if the shop turned it on, "Picked for you". Loaded
 * after the page so the page stays cached; renders nothing for everyone else.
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

  if (!data || (!data.fresh.length && !data.picks?.length)) return null;

  return (
    <>
      {data.fresh.length > 0 && (
        <RailSection
          title="New in your size"
          href={`/shop${buildShopQuery({ sizes: data.sizes, sort: "newest" })}`}
        >
          <ProductRail products={data.fresh} />
        </RailSection>
      )}
      {data.picks?.length > 0 && (
        <RailSection title="Picked for you" href="/account" linkLabel="Change this">
          <ProductRail products={data.picks} />
        </RailSection>
      )}
    </>
  );
}
