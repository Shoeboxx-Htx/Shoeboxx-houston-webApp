"use client";

import { useEffect, useState } from "react";
import { ProductRail } from "@/components/product/product-grid";
import { RailSection } from "@/components/storefront/rail-section";
import { buildShopQuery } from "@/lib/shop-params";
import type { ForYouPayload } from "@/app/api/for-you/route";

/**
 * "New in your size" on the home page: only for shoppers who told us a size,
 * and only built from that. Loaded after the page so the page stays static;
 * renders nothing for everyone else.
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

  if (!data || !data.fresh.length) return null;

  return (
    <RailSection
      title="New in your size"
      href={`/shop${buildShopQuery({ sizes: data.sizes, sort: "newest" })}`}
    >
      <ProductRail products={data.fresh} />
    </RailSection>
  );
}
