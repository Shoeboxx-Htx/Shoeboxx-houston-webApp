import { NextResponse } from "next/server";
import { getSiteUrl } from "@/lib/env";
import { qrPng } from "@/lib/qr";

export const runtime = "nodejs";

/**
 * PNG of a pickup pass QR, for emails (which don't render inline SVG). It only
 * encodes the URL it's given — no lookup, so it reveals nothing about orders.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{16,80}$/.test(token)) {
    return NextResponse.json({ error: "Invalid token" }, { status: 400 });
  }
  const png = await qrPng(`${getSiteUrl()}/pickup/${token}`, 400);
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
