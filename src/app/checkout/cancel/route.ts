import { NextRequest, NextResponse } from "next/server";
import { closeOpenCheckout } from "@/lib/open-checkout";
import { getSiteUrl } from "@/lib/env";
import { safeReturnPath } from "@/lib/safe-path";

export const dynamic = "force-dynamic";

/**
 * Where Stripe's "back" arrow lands: free the pair this shopper was holding,
 * then return them to it, ready to buy again.
 */
export async function GET(req: NextRequest) {
  await closeOpenCheckout();
  return NextResponse.redirect(new URL(safeReturnPath(req.nextUrl.searchParams.get("to")), getSiteUrl()), 303);
}
