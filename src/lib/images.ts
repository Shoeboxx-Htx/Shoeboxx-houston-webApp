import { getPublicEnv } from "@/lib/env";
import { PRODUCT_IMAGES_BUCKET } from "@/lib/constants";

/**
 * Resolve a stored image reference to a URL next/image can optimize.
 * Supports three forms so the app works before, during, and after real photos
 * are uploaded:
 *   - absolute http(s) URL  -> used as-is
 *   - "/..." local asset    -> used as-is (public/)
 *   - bare storage path      -> Supabase Storage public object URL
 */
export function resolveImageUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith("/")) return path;
  try {
    const { NEXT_PUBLIC_SUPABASE_URL } = getPublicEnv();
    return `${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/${path}`;
  } catch {
    return null;
  }
}

export function firstImage(paths: string[] | null | undefined): string | null {
  return resolveImageUrl(paths?.[0]);
}

/**
 * A tiny dark shimmer used as the blur placeholder until per-image blur data is
 * generated at upload time (Phase 4).
 */
export const SHIMMER_BLUR =
  "data:image/svg+xml;base64," +
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#151311"/></svg>`,
  ).toString("base64");
