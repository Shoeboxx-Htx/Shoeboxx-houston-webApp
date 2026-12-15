import "server-only";
import { unstable_cache } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { DEFAULT_SHOP, shopFromRow, type ShopSettings } from "@/lib/shop";

export const SHOP_SETTINGS_TAG = "shop-settings";

/**
 * The shop's settings (0020), cached and refreshed when the owner saves them.
 * Falls back to DEFAULT_SHOP if the row/view isn't there yet, so the site
 * keeps working before the migration runs.
 */
export const getShopSettings = unstable_cache(
  async (): Promise<ShopSettings> => {
    try {
      const supabase = createSupabasePublicClient();
      const { data, error } = await supabase.from("shop_settings_public").select("*").maybeSingle();
      if (error || !data) return DEFAULT_SHOP;
      return shopFromRow(data as Record<string, unknown>);
    } catch {
      return DEFAULT_SHOP;
    }
  },
  ["shop-settings"],
  { tags: [SHOP_SETTINGS_TAG], revalidate: 300 },
);
