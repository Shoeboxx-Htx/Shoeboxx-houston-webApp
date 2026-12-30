import "server-only";
import { unstable_cache } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { getShopSettings } from "@/lib/shop-settings";
import { shopAddressKnown } from "@/lib/shop";
import type { StoreFeatures } from "@/components/shop-provider";

export const STORE_FEATURES_TAG = "store-features";

/** Whether the shop has anything on the Drops and Deals pages. */
const getBoards = unstable_cache(
  async (): Promise<{ drops: boolean; deals: boolean }> => {
    const any = async (view: "releases_public" | "deals_public") => {
      const { data, error } = await createSupabasePublicClient().from(view).select("id").limit(1);
      return !error && (data?.length ?? 0) > 0;
    };
    try {
      const [drops, deals] = await Promise.all([any("releases_public"), any("deals_public")]);
      return { drops, deals };
    } catch {
      return { drops: false, deals: false };
    }
  },
  ["store-features"],
  { tags: [STORE_FEATURES_TAG], revalidate: 300 },
);

/**
 * What the storefront should offer right now. An empty Drops or Deals page
 * isn't linked, and shipping isn't offered until it can return a real price
 * (same conditions as getShippingQuotes).
 */
export async function getStoreFeatures(): Promise<StoreFeatures> {
  const [shop, boards] = await Promise.all([getShopSettings(), getBoards()]);
  const shipping = process.env.SHIPPO_API_KEY?.trim()
    ? shopAddressKnown(shop)
    : process.env.SHIPPING_FALLBACK_RATES === "true";
  return { ...boards, shipping };
}
