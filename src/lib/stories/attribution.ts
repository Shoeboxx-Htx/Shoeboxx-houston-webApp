import "server-only";
import { cookies } from "next/headers";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { STORY_COOKIE, isStoryCode } from "@/lib/stories/codes";

/** The story short link this browser tapped in the last 7 days, if any. */
export async function readStoryCode(): Promise<string | null> {
  const v = (await cookies()).get(STORY_COOKIE)?.value?.toLowerCase();
  return isStoryCode(v) ? v : null;
}

/** story_posts.id for a short link code (null if unknown). */
export async function storyPostIdForCode(code: string | null | undefined): Promise<string | null> {
  if (!isStoryCode(code)) return null;
  const { data } = await createSupabaseAdminClient()
    .from("story_posts")
    .select("id")
    .eq("code", code)
    .maybeSingle();
  return data?.id ?? null;
}

/** Credit an order to the story post that brought the buyer (best-effort). */
export async function attributeOrderToStory(orderId: string, code: string | null | undefined): Promise<void> {
  const postId = await storyPostIdForCode(code);
  if (!postId) return;
  const { error } = await createSupabaseAdminClient()
    .from("orders")
    .update({ story_post_id: postId })
    .eq("id", orderId)
    .is("story_post_id", null);
  if (error) console.error("[story] attribution failed", error.message);
}
