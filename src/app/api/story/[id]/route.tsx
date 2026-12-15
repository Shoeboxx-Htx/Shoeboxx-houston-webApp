import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { can, getMyProfile } from "@/lib/auth/profile";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadStoryContent } from "@/lib/stories/content";
import { renderStory } from "@/lib/stories/render";
import { getShopSettings } from "@/lib/shop-settings";

export const dynamic = "force-dynamic";

/**
 * The 1080x1920 story image for a post, or `?format=post` for the 1080x1350
 * feed version (staff with manage_marketing only).
 * `?download=1` saves it as a file so it can go straight into Instagram.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!z.string().uuid().safeParse(id).success) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  if (!can(await getMyProfile(), "manage_marketing")) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const { data: post } = await createSupabaseAdminClient()
    .from("story_posts")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (!post) return NextResponse.json({ error: "not found" }, { status: 404 });

  const [content, shop] = await Promise.all([loadStoryContent(post), getShopSettings()]);
  return renderStory(content, {
    brand: { name: shop.name, city: (shop.cityLabel || shop.city).replace(/,.*$/, "") },
    download: req.nextUrl.searchParams.get("download") === "1",
    format: req.nextUrl.searchParams.get("format") === "post" ? "post" : "story",
  });
}
