import { can, getMyProfile, requirePermission } from "@/lib/auth/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getSiteUrl } from "@/lib/env";
import { StoryMaker, StoryList, type StoryPick, type StoryListItem } from "@/components/admin/stories/story-maker";
import { pairName } from "@/lib/product-name";

export const dynamic = "force-dynamic";

/**
 * Social posts: get a tracked short link to a pair, a few pairs or any page,
 * plus (for pairs) a ready story, feed picture, video and caption. Taps and
 * sales per link show below.
 */
export default async function StoriesPage() {
  await requirePermission("manage_marketing");
  const supabase = await createSupabaseServerClient();
  const [{ data: products }, { data: units }, { data: posts }, { data: stats }, me] = await Promise.all([
    supabase
      .from("products")
      .select("id, brand, model, colorway, slug")
      .eq("status", "live")
      .order("updated_at", { ascending: false })
      .limit(400),
    supabase
      .from("units")
      .select("id, product_id, size, asking_price")
      .eq("status", "available")
      .limit(2000),
    supabase
      .from("story_posts")
      .select("*")
      .eq("archived", false)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("story_post_stats").select("*"),
    getMyProfile(),
  ]);

  const picks: StoryPick[] = (products ?? [])
    .map((p) => ({
      id: p.id,
      label: [pairName(p), p.colorway].filter(Boolean).join(" "),
      brand: p.brand,
      units: (units ?? [])
        .filter((u) => u.product_id === p.id)
        .map((u) => ({ id: u.id, size: u.size, price: Number(u.asking_price) })),
    }))
    .filter((p) => p.units.length > 0);

  const names = new Map((products ?? []).map((p) => [p.id, pairName(p)]));
  const statFor = new Map((stats ?? []).map((s) => [s.post_id, s]));
  const host = new URL(getSiteUrl()).host;
  const list: StoryListItem[] = (posts ?? []).map((p) => {
    const s = statFor.get(p.id);
    return {
      id: p.id,
      code: p.code,
      shortUrl: `${host}/s/${p.code}`,
      template: p.template,
      headline: p.headline,
      createdAt: p.created_at,
      targetPath: p.target_path,
      pairs: p.product_ids.map((id) => names.get(id) ?? "Sold out style"),
      clicks: Number(s?.clicks ?? 0),
      visitors: Number(s?.visitors ?? 0),
      orders: Number(s?.orders ?? 0),
      revenue: s?.revenue != null ? Number(s.revenue) : null,
    };
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <div>
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">Get a link</h1>
        <p className="text-sm text-muted-foreground">
          Make a short link for an Instagram story, a post or your TikTok bio. Every link counts taps and sales for 7
          days, so you can see which posts sell.
        </p>
      </div>
      <StoryMaker picks={picks} />
      <StoryList items={list} showRevenue={can(me, "view_financials")} />
    </div>
  );
}
