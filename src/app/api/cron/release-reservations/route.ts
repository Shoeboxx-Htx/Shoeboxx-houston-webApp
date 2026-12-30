import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { CATALOG_TAG } from "@/lib/queries/products";
import { runHuntMaintenance } from "@/lib/hunt/matching";
import { runPersonalEmails } from "@/lib/personalize/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Daily job: releases expired reservations, quietly closes year-old Hunt List
 * entries, schedules personal emails (only if the owner turned them on), and
 * prunes old anonymous browsing.
 * Releasing: a backstop that returns any expired reservations to available.
 * The Stripe checkout.session.expired webhook handles this promptly in the
 * normal flow; this catches anything the webhook missed (Vercel Hobby cron is
 * daily-only — see vercel.json). Protected by CRON_SECRET (Vercel Cron sends it
 * as a Bearer token automatically). On the live site it refuses to run without
 * one, or anyone could open this address and start the job; lapsed holds are
 * still freed inline by reserve_unit_hold.
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret && process.env.VERCEL_ENV === "production") {
    console.error("[cron] CRON_SECRET isn't set, so the daily job didn't run (see Settings > Setup check)");
    return NextResponse.json({ error: "CRON_SECRET not set" }, { status: 503 });
  }
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { data, error } = await createSupabaseAdminClient().rpc(
      "release_expired_reservations",
    );
    if (error) throw new Error(error.message);
    if ((data ?? 0) > 0) revalidateTag(CATALOG_TAG, "max");

    // Hunt List: quietly close entries older than a year (no reminder email).
    const hunt = await runHuntMaintenance();

    // Anonymous browsing that never joined a profile is kept 180 days.
    const admin = createSupabaseAdminClient();
    const cutoff = new Date(Date.now() - 180 * 86_400_000).toISOString();
    await admin.from("customer_events").delete().is("customer_id", null).lt("created_at", cutoff);
    await admin.from("swipes").delete().is("customer_id", null).lt("created_at", cutoff);

    // Automatic personal emails (new in your size, markdown alerts). Off
    // unless the owner turns them on in Settings; then at most one per
    // customer every N days. Isolated so a failure here doesn't fail the
    // reservation cleanup.
    let personal: unknown = null;
    try {
      personal = await runPersonalEmails();
    } catch (err) {
      console.error("[cron] personal emails failed:", err);
      personal = { error: "failed" };
    }

    // Store credit never expires. This only gives BACK credit that was set
    // aside for a checkout the customer abandoned (webhook missed).
    const { data: creditVoided } = await admin.rpc("void_stale_credit_holds");
    // Trade-in offers past their date.
    await admin.rpc("expire_trade_offers");

    return NextResponse.json({
      released: data ?? 0,
      hunt,
      personal,
      creditVoided: creditVoided ?? 0,
    });
  } catch (err) {
    console.error("[cron] release-reservations failed:", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
