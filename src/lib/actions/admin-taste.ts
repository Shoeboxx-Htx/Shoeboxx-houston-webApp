"use server";

import { z } from "zod";
import { requireStaffPermission, refreshCaches } from "@/lib/admin-guard";

const tag = z.string().trim().min(1).max(40);

const tasteSchema = z.object({
  silhouette: z.string().trim().max(60).nullable(),
  cut: z.enum(["low", "mid", "high"]).nullable(),
  colors: z.array(tag).max(8),
  materials: z.array(tag).max(8),
  collaborator: z.string().trim().max(60).nullable(),
  story_tags: z.array(tag).max(10),
  style_tags: z.array(tag).max(8),
  release_year: z.number().int().min(1900).max(2100).nullable(),
});

const dedupe = (xs: string[]) => [...new Map(xs.map((x) => [x.toLowerCase(), x])).values()];

/**
 * Save a style's taste tags (0050). Saved tags override the name-based
 * guesses from then on (taste_source = 'staff').
 */
export async function saveTasteTags(id: string, input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsedId = z.string().uuid().safeParse(id);
  const parsed = tasteSchema.safeParse(input);
  if (!parsedId.success || !parsed.success) return { ok: false, message: "Check the tags and try again." };
  const supabase = await requireStaffPermission("manage_inventory");
  const d = parsed.data;
  const { error } = await supabase
    .from("products")
    .update({
      silhouette: d.silhouette || null,
      cut: d.cut,
      colors: dedupe(d.colors),
      materials: dedupe(d.materials),
      collaborator: d.collaborator || null,
      story_tags: dedupe(d.story_tags.filter((s) => s.toLowerCase() !== "collab")),
      style_tags: dedupe(d.style_tags),
      release_year: d.release_year,
      taste_source: "staff",
    })
    .eq("id", parsedId.data);
  if (error) {
    return {
      ok: false,
      message: /column .* does not exist/i.test(error.message)
        ? "Run the 0050 taste-tags SQL in Supabase first."
        : error.message,
    };
  }
  refreshCaches();
  return { ok: true };
}

/** Go back to guessing tags from the name. */
export async function resetTasteTags(id: string): Promise<{ ok: boolean; message?: string }> {
  const parsedId = z.string().uuid().safeParse(id);
  if (!parsedId.success) return { ok: false };
  const supabase = await requireStaffPermission("manage_inventory");
  const { error } = await supabase
    .from("products")
    .update({
      silhouette: null,
      cut: null,
      colors: [],
      materials: [],
      collaborator: null,
      story_tags: [],
      style_tags: [],
      release_year: null,
      taste_source: null,
    })
    .eq("id", parsedId.data);
  if (error) return { ok: false, message: error.message };
  refreshCaches();
  return { ok: true };
}
