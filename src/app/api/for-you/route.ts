import { NextResponse } from "next/server";
import { getCatalog } from "@/lib/queries/products";
import { getShopperContext } from "@/lib/personalize/context";
import { canPersonalize, newInYourSize, rankForYou } from "@/lib/personalize/rank";
import type { ProductWithUnits } from "@/lib/domain/product";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ForYouPayload {
  fresh: ProductWithUnits[];
  picked: ProductWithUnits[];
  sizes: string[];
}

/**
 * Home page personal rails, fetched by the browser so the home page itself
 * stays static (and fast) for everyone. Returns only public catalog data.
 */
export async function GET() {
  const empty: ForYouPayload = { fresh: [], picked: [], sizes: [] };
  const ctx = await getShopperContext();
  if (!canPersonalize(ctx)) return NextResponse.json(empty, { headers: { "Cache-Control": "private, no-store" } });

  const catalog = await getCatalog();
  const fresh = ctx.sizes.length ? newInYourSize(catalog, ctx, 7).slice(0, 8) : [];
  const freshIds = new Set(fresh.map((p) => p.id));
  const picked =
    (ctx.taste?.signals ?? 0) >= 3 ? rankForYou(catalog.filter((p) => !freshIds.has(p.id)), ctx).slice(0, 8) : [];
  const body: ForYouPayload = { fresh, picked: picked.length >= 4 ? picked : [], sizes: ctx.sizes };
  return NextResponse.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
