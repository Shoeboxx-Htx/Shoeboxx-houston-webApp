import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { CLIENT_EVENT_TYPES } from "@/lib/constants";
import { currentShopper, ensureAnonId } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  type: z.enum(CLIENT_EVENT_TYPES),
  productId: z.string().uuid().optional(),
  unitId: z.string().uuid().optional(),
  size: z.string().trim().max(20).optional(),
  brand: z.string().trim().max(60).optional(),
  query: z.string().trim().max(120).optional(),
  results: z.number().int().min(0).max(10000).optional(),
});

const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;

// Best-effort per-instance throttle so one browser can't flood the log.
const recent = new Map<string, number[]>();
function allow(key: string, perMinute = 60): boolean {
  const now = Date.now();
  const hits = (recent.get(key) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= perMinute) return false;
  hits.push(now);
  recent.set(key, hits);
  if (recent.size > 5000) recent.clear();
  return true;
}

/**
 * Browsing signals from the storefront (views, sizes picked, searches). They
 * build each shopper's profile. Honors Global Privacy Control: browsers that
 * send Sec-GPC: 1 aren't tracked (explicit actions like joining the Hunt List
 * are still recorded, since the shopper asked for them).
 */
export async function POST(req: NextRequest) {
  if (req.headers.get("sec-gpc") === "1" || BOT_RE.test(req.headers.get("user-agent") ?? "")) {
    return new NextResponse(null, { status: 204 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  const anonId = await ensureAnonId();
  if (!allow(anonId)) return new NextResponse(null, { status: 429 });
  const shopper = await currentShopper();
  const e = parsed.data;
  await logCustomerEvent({
    type: e.type,
    customerId: shopper.customerId,
    anonId,
    productId: e.productId,
    unitId: e.unitId,
    size: e.size,
    brand: e.brand,
    query: e.query,
    props: e.results != null ? { results: e.results } : {},
  });
  return new NextResponse(null, { status: 204 });
}
