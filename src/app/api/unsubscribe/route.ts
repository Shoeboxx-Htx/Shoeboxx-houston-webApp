import { NextRequest, NextResponse } from "next/server";
import { suppressEmail, verifyUnsubscribe } from "@/lib/email/unsubscribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * RFC 8058 one-click unsubscribe. Gmail/Yahoo/Apple Mail POST here when the
 * user hits their built-in "Unsubscribe" button (List-Unsubscribe header).
 * POST-only so link scanners that GET URLs can't opt people out by accident.
 */
export async function POST(req: NextRequest) {
  const email = verifyUnsubscribe(
    req.nextUrl.searchParams.get("e"),
    req.nextUrl.searchParams.get("t"),
  );
  if (!email) {
    return NextResponse.json({ error: "Invalid unsubscribe link" }, { status: 400 });
  }
  const ok = await suppressEmail(email, "one_click");
  if (!ok) return NextResponse.json({ error: "Try again" }, { status: 500 });
  return NextResponse.json({ unsubscribed: true });
}
