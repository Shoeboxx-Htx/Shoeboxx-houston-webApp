import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/queries/products";
import { getShopperContext } from "@/lib/personalize/context";
import { canPersonalize, newInYourSize, rankForYou } from "@/lib/personalize/rank";
import { getHomeLayout } from "@/lib/home-layout-server";
import type { ProductWithUnits } from "@/lib/domain/product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ForYouPayload {
  fresh: ProductWithUnits[];
  sizes: string[];
  /** Only when the shop turned on "Picked for you" at /admin/home-page. */
  picks: ProductWithUnits[];
}

const MIN_ROW = 2;

/**
 * The home page's personal rows, fetched by the browser so the home page
 * stays cached for everyone. How personal it gets is the shop's choice
 * (/admin/home-page): nothing, "New in your size" (from sizes the shopper
 * gave us), or that plus "Picked for you". Shoppers who switched
 * personalization off in their account get nothing. Public catalog data only.
 */
export async function GET() {
  const empty: ForYouPayload = { fresh: [], sizes: [], picks: [] };
  const headers = { "Cache-Control": "private, no-store" };
  const layout = await getHomeLayout();
  if (layout.personalize === "off") return NextResponse.json(empty, { headers });

  const ctx = await getShopperContext();
  if (!canPersonalize(ctx)) return NextResponse.json(empty, { headers });

  const catalog = await getCatalog();
  const fresh = ctx.sizes.length ? newInYourSize(catalog, ctx, 7).slice(0, 8) : [];
  const freshIds = new Set(fresh.map((p) => p.id));
  const picks =
    layout.personalize === "picks" && (ctx.taste?.signals ?? 0) >= 3
      ? rankForYou(catalog.filter((p) => !freshIds.has(p.id)), ctx).slice(0, 10)
      : [];
  const body: ForYouPayload = {
    fresh: fresh.length >= MIN_ROW ? fresh : [],
    sizes: ctx.sizes,
    picks: picks.length >= MIN_ROW ? picks : [],
  };
  return NextResponse.json(body, { headers });
}
