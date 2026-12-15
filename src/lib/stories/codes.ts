/** Short link codes: lowercase letters + digits, no look-alikes (0/o, 1/l/i). */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function newStoryCode(length = 5): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** A path on this site; MUST match story_posts_target_path (0062). */
export const STORY_TARGET_RE = /^\/(?!\/)[A-Za-z0-9/_?=&%.,+-]*$/;

/** MUST match story_posts_code_format (0033). */
export function isStoryCode(v: string | null | undefined): v is string {
  return !!v && /^[a-z0-9]{4,8}$/.test(v);
}

export const STORY_COOKIE = "sbx_story";
/** A story tap counts toward a sale for this long. */
export const STORY_ATTRIBUTION_DAYS = 7;

/** Where a short link lands, tagged so analytics can see it came from a story. */
export function storyLandingUrl(site: string, targetPath: string, code: string): string {
  // Only ever this site: "//other.example" would otherwise resolve off-site.
  let url = new URL(targetPath, site);
  if (url.origin !== new URL(site).origin) url = new URL("/", site);
  url.searchParams.set("utm_source", "instagram");
  url.searchParams.set("utm_medium", "story");
  url.searchParams.set("utm_campaign", code);
  return url.toString();
}
