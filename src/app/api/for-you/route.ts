import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/queries/products";
import { getShopperContext } from "@/lib/personalize/context";
import { canPersonalize, newInYourSize } from "@/lib/personalize/rank";
import type { ProductWithUnits } from "@/lib/domain/product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ForYouPayload {
  fresh: ProductWithUnits[];
  sizes: string[];
}

/**
 * "New in your size" on the home page, built only from the sizes the shopper
 * told us. Fetched by the browser so the home page stays static (and fast)
 * for everyone. Returns only public catalog data. Deliberately no
 * "picked for you from what you browse" rail: it reads as being watched.
 */
export async function GET() {
  const empty: ForYouPayload = { fresh: [], sizes: [] };
  const ctx = await getShopperContext();
  if (!canPersonalize(ctx)) return NextResponse.json(empty, { headers: { "Cache-Control": "private, no-store" } });

  const catalog = await getCatalog();
  const fresh = ctx.sizes.length ? newInYourSize(catalog, ctx, 7).slice(0, 8) : [];
  const body: ForYouPayload = { fresh: fresh.length >= 2 ? fresh : [], sizes: ctx.sizes };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
