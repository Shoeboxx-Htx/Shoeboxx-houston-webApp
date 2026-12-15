import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ensureAnonId, linkSecret } from "@/lib/customers/identity";
import { getSiteUrl } from "@/lib/env";
import { STORY_ATTRIBUTION_DAYS, STORY_COOKIE, isStoryCode, storyLandingUrl } from "@/lib/stories/codes";

export const dynamic = "force-dynamic";

/** A unique-visitor key that changes daily and can't be turned back into an IP. */
function visitorHash(req: NextRequest): string | null {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
  if (!ip) return null;
  const day = new Date().toISOString().slice(0, 10);
  const ua = req.headers.get("user-agent") ?? "";
  return createHash("sha256").update(`${linkSecret()}|${day}|${ip}|${ua}`).digest("hex").slice(0, 32);
}

/**
 * Story short link: /s/<code>. Logs the tap, remembers the post for 7 days
 * (so a sale can be credited to it), then sends the shopper to the page.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const site = getSiteUrl();
  const code = (await ctx.params).code.toLowerCase();
  if (!isStoryCode(code)) return NextResponse.redirect(new URL("/", site), 302);

  const admin = createSupabaseAdminClient();
  const { data: post } = await admin
    .from("story_posts")
    .select("id, code, target_path")
    .eq("code", code)
    .maybeSingle();
  if (!post) return NextResponse.redirect(new URL("/", site), 302);

  // Link-preview bots (Instagram fetches the sticker URL) shouldn't count.
  const ua = req.headers.get("user-agent") ?? "";
  const bot = /bot|crawler|spider|facebookexternalhit|preview|slurp/i.test(ua);
  if (!bot) {
    const anonId = await ensureAnonId().catch(() => null);
    await admin
      .from("story_clicks")
      .insert({ post_id: post.id, visitor_hash: visitorHash(req), anon_id: anonId })
      .then(({ error }) => {
        if (error) console.error("[story] click log failed", error.message);
      });
  }

  const res = NextResponse.redirect(storyLandingUrl(site, post.target_path, post.code), 302);
  if (!bot) {
    res.cookies.set(STORY_COOKIE, post.code, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * STORY_ATTRIBUTION_DAYS,
    });
  }
  res.headers.set("cache-control", "private, no-store");
  return res;
}
