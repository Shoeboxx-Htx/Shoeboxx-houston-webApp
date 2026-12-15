import { NextRequest, NextResponse } from "next/server";
import { runMarkdownReview } from "@/lib/pricing/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// The AI review of a big list can take a minute.
export const maxDuration = 120;

/**
 * Weekly stale-inventory review (Mondays, see vercel.json). Protected by
 * CRON_SECRET when set (Vercel Cron sends it as a Bearer token).
 */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    return NextResponse.json(await runMarkdownReview());
  } catch (err) {
    console.error("[cron] markdown review failed:", err);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
