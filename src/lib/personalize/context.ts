import "server-only";
import { cache } from "react";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { currentShopper } from "@/lib/customers/identity";
import { readSwipePrefs } from "@/lib/swipe/prefs";
import { cleanSizeList } from "@/lib/sizes";
import { loadTasteData } from "@/lib/personalize/signals";
import type { ShopperTaste } from "@/lib/personalize/rank";

export interface ShopperContext extends ShopperTaste {
  customerId: string | null;
  /** They switched personalization off in their account. */
  optedOut: boolean;
}

/**
 * The current shopper's sizes + taste for "For you" ordering, once per
 * request. Null when we know nothing about them, or they turned it off.
 * Best-effort: any failure falls back to the normal (non-personal) shop.
 */
export const getShopperContext = cache(async (): Promise<ShopperContext | null> => {
  try {
    const shopper = await currentShopper();
    if (!shopper.customerId && !shopper.anonId) return null;

    if (shopper.customerId) {
      const { data } = await createSupabaseAdminClient()
        .from("customers")
        .select("personalize")
        .eq("id", shopper.customerId)
        .maybeSingle();
      if (data && !data.personalize) {
        return { customerId: shopper.customerId, optedOut: true, sizes: [], taste: null };
      }
    }

    const [prefs, data] = await Promise.all([
      readSwipePrefs(shopper.customerId),
      loadTasteData({ customerId: shopper.customerId, anonId: shopper.anonId }),
    ]);
    const unique = [...new Set([...cleanSizeList(prefs.shoeSizes), ...cleanSizeList(prefs.apparelSizes)])];
    if (!unique.length && !data?.taste.signals) return null;
    return { customerId: shopper.customerId, optedOut: false, sizes: unique, taste: data?.taste ?? null };
  } catch (err) {
    console.warn("[personalize] context failed:", err);
    return null;
  }
});
