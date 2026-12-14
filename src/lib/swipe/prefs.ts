import "server-only";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { cleanSizeList } from "@/lib/sizes";
import { SWIPE_KINDS, type SwipeKind } from "@/lib/swipe/deck-rules";

const LEGACY_SIZES_COOKIE = "sbx_sizes";
export const PREFS_COOKIE = "sbx_swipe";

export interface SwipePrefs {
  kinds: SwipeKind[];
  shoeSizes: string[];
  apparelSizes: string[];
}

export function parsePrefsCookie(raw: string | undefined): SwipePrefs | null {
  if (!raw) return null;
  const parts = Object.fromEntries(
    raw.split("|").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i), p.slice(i + 1)];
    }),
  );
  const kinds = (parts.k ?? "").split(",").filter((k: string): k is SwipeKind => (SWIPE_KINDS as readonly string[]).includes(k));
  return {
    kinds,
    shoeSizes: cleanSizeList((parts.s ?? "").split(",")),
    apparelSizes: cleanSizeList((parts.a ?? "").split(",")),
  };
}

/** Is there enough to build a deck? Each chosen kind needs at least one size. */
export function prefsComplete(p: SwipePrefs): boolean {
  if (!p.kinds.length) return false;
  if (p.kinds.includes("shoes") && !p.shoeSizes.length) return false;
  if (p.kinds.includes("clothing") && !p.apparelSizes.length) return false;
  return true;
}

/**
 * Deck preferences: the profile's sizes when known, else the ones picked on
 * this browser. What to swipe (shoes/clothing) lives on this browser; if it
 * was never picked, it's inferred from which sizes the profile has.
 */
export async function readSwipePrefs(customerId: string | null): Promise<SwipePrefs> {
  const jar = await cookies();
  const local = parsePrefsCookie(jar.get(PREFS_COOKIE)?.value) ?? {
    kinds: [],
    shoeSizes: cleanSizeList((jar.get(LEGACY_SIZES_COOKIE)?.value ?? "").split(",")),
    apparelSizes: [],
  };
  let shoeSizes = local.shoeSizes;
  let apparelSizes = local.apparelSizes;
  if (customerId) {
    const { data } = await createSupabaseAdminClient()
      .from("customers")
      .select("shoe_sizes, apparel_sizes")
      .eq("id", customerId)
      .maybeSingle();
    if (data?.shoe_sizes?.length) shoeSizes = data.shoe_sizes;
    if (data?.apparel_sizes?.length) apparelSizes = data.apparel_sizes;
  }
  let kinds = local.kinds;
  if (!kinds.length) {
    if (shoeSizes.length) kinds = [...kinds, "shoes"];
    if (apparelSizes.length) kinds = [...kinds, "clothing"];
  }
  return { kinds, shoeSizes, apparelSizes };
}

