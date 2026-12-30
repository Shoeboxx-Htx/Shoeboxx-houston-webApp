import "server-only";
import { unstable_cache } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { DEFAULT_SHOP, shopFromRow, type ShopSettings } from "@/lib/shop";

export const SHOP_SETTINGS_TAG = "shop-settings";

const readShopSettings = unstable_cache(
  async (): Promise<ShopSettings> => {
    const supabase = createSupabasePublicClient();
    const { data, error } = await supabase.from("shop_settings_public").select("*").maybeSingle();
    // Thrown, so a passing database problem is never cached as "no address".
    if (error) throw new Error(`shop settings: ${error.message}`);
    return data ? shopFromRow(data as Record<string, unknown>) : DEFAULT_SHOP;
  },
  ["shop-settings"],
  { tags: [SHOP_SETTINGS_TAG], revalidate: 300 },
);

/**
 * The shop's settings (0020), cached and refreshed when the owner saves them.
 * Falls back to DEFAULT_SHOP if the row/view isn't there yet or the database
 * can't be reached, so the site keeps working.
 */
export async function getShopSettings(): Promise<ShopSettings> {
  try {
    return await readShopSettings();
  } catch (err) {
    console.error("[shop] using built-in settings:", err instanceof Error ? err.message : err);
    return DEFAULT_SHOP;
  }
}
