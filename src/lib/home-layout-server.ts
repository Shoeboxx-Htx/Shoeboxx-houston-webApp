import "server-only";
import { unstable_cache } from "next/cache";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { DEFAULT_HOME_LAYOUT, normalizeHomeLayout, type HomeLayout } from "@/lib/home-layout";

export const HOME_LAYOUT_TAG = "home-layout";

/**
 * The home page layout (0062), cached and refreshed when someone saves it at
 * /admin/home-page. Defaults if the row or view isn't there yet.
 */
export const getHomeLayout = unstable_cache(
  async (): Promise<HomeLayout> => {
    try {
      const { data, error } = await createSupabasePublicClient()
        .from("storefront_home_public")
        .select("layout")
        .maybeSingle();
      if (error || !data) return DEFAULT_HOME_LAYOUT;
      return normalizeHomeLayout(data.layout);
    } catch {
      return DEFAULT_HOME_LAYOUT;
    }
  },
  ["home-layout"],
  { tags: [HOME_LAYOUT_TAG], revalidate: 300 },
);
