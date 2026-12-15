import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { resolveImageUrl } from "@/lib/images";
import { getSiteUrl } from "@/lib/env";
import { sortSizes } from "@/lib/stories/sizes";
import type { StoryPostRow } from "@/lib/types/database-commerce";

export interface StoryPair {
  productId: string;
  brand: string;
  model: string;
  colorway: string | null;
  image: string | null;
  /** In-stock sizes (available units only). */
  sizes: string[];
  /** Lowest asking price in stock, or the chosen pair's price. */
  price: number | null;
  /** The chosen pair (single / price drop). */
  unit: { size: string; grade: string; price: number } | null;
}

export interface StoryContent {
  template: StoryPostRow["template"];
  headline: string | null;
  code: string;
  shortUrl: string;
  wasPrice: number | null;
  pairs: StoryPair[];
}

function absolute(url: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return new URL(url, getSiteUrl()).toString();
}

/**
 * What a story image shows: public listing data only (asking prices of pairs
 * for sale, never what anything sold for).
 */
export async function loadStoryContent(post: StoryPostRow): Promise<StoryContent> {
  const admin = createSupabaseAdminClient();
  // Link posts can have no pairs at all.
  const [{ data: products }, { data: units }] = post.product_ids.length
    ? await Promise.all([
        admin.from("products").select("id, brand, model, colorway, hero_images").in("id", post.product_ids),
        admin
          .from("units")
          .select("id, product_id, size, condition_grade, asking_price, status, unit_photos")
          .in("product_id", post.product_ids)
          .in("status", ["available", "reserved"])
          .limit(500),
      ])
    : [{ data: [] }, { data: [] }];
  const chosen = new Set(post.unit_ids);
  const pairs: StoryPair[] = post.product_ids
    .map((pid) => (products ?? []).find((p) => p.id === pid))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .map((p) => {
      const own = (units ?? []).filter((u) => u.product_id === p.id);
      const pick = own.find((u) => chosen.has(u.id)) ?? null;
      const prices = own.map((u) => Number(u.asking_price)).filter((n) => n > 0);
      const photo = pick?.unit_photos?.[0] ?? p.hero_images?.[0] ?? null;
      return {
        productId: p.id,
        brand: p.brand,
        model: p.model,
        colorway: p.colorway,
        image: absolute(resolveImageUrl(photo)),
        sizes: sortSizes([...new Set(own.map((u) => u.size))]),
        price: pick ? Number(pick.asking_price) : prices.length ? Math.min(...prices) : null,
        unit: pick ? { size: pick.size, grade: pick.condition_grade, price: Number(pick.asking_price) } : null,
      };
    });

  const site = getSiteUrl();
  return {
    template: post.template,
    headline: post.headline,
    code: post.code,
    shortUrl: `${new URL(site).host}/s/${post.code}`,
    wasPrice: post.was_price != null ? Number(post.was_price) : null,
    pairs,
  };
}
