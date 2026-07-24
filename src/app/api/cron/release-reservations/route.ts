import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CATALOG_TAG } from "@/lib/queries/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Daily backstop that releases any expired reservations back to available.
 * The Stripe checkout.session.expired webhook handles this promptly in the
 * normal flow; this catches anything the webhook missed (Vercel Hobby cron is
 * daily-only — see vercel.json). Protected by CRON_SECRET when set (Vercel Cron
 * sends it as a Bearer token automatically).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { data, error } = await createSupabaseAdminClient().rpc(
      "release_expired_reservations",
    );
    if (error) throw new Error(error.message);
    if ((data ?? 0) > 0) revalidateTag(CATALOG_TAG, "max");
    return NextResponse.json({ released: data ?? 0 });
  } catch (err) {
    console.error("[cron] release-reservations failed:", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
