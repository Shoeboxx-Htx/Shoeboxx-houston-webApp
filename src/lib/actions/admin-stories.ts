"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { STORY_TARGET_RE, newStoryCode } from "@/lib/stories/codes";
import { loadStoryContent } from "@/lib/stories/content";
import { buildCaption, pairName, type Platform } from "@/lib/stories/caption";
import { getShopSettings } from "@/lib/shop-settings";
import { resolveImageUrl } from "@/lib/images";
import { getSiteUrl } from "@/lib/env";
import type { StoryPostRow } from "@/lib/types/database-commerce";

export type StoryActionResult = { ok: true; id: string; code: string } | { ok: false; message: string };

const createSchema = z
  .object({
    template: z.enum(["single", "multi", "price_drop", "link"]),
    productIds: z.array(z.string().uuid()).max(6).default([]),
    unitId: z.string().uuid().optional().nullable(),
    headline: z.string().trim().max(80).optional(),
    /** Optional: where the link sends people. Defaults to the product (or the shop for drops). */
    targetPath: z
      .string()
      .trim()
      .max(300)
      .transform((v) => {
        // Accept a pasted full address of this site and keep just the path.
        const m = v.match(/^https?:\/\/[^/]+(\/.*)?$/i);
        return m ? m[1] || "/" : v;
      })
      .pipe(z.string().regex(STORY_TARGET_RE, "Use a page on this site, like /shop or /product/…"))
      .optional()
      .or(z.literal("")),
  })
  .refine((v) => v.template !== "link" || !!v.targetPath, {
    message: "Pick the page the link should open.",
  })
  .refine((v) => v.template === "multi" || v.template === "link" || v.productIds.length === 1, {
    message: "Pick one pair for this template.",
  })
  .refine((v) => v.template !== "multi" || v.productIds.length >= 2, {
    message: "A drop post needs at least 2 styles.",
  })
  .refine((v) => v.template !== "price_drop" || !!v.unitId, {
    message: "Pick the size that dropped in price.",
  });

/** Make a story post and its short link. */
export async function createStoryPostAction(input: unknown): Promise<StoryActionResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;

  const supabase = await requireStaffPermission("manage_marketing");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const admin = createSupabaseAdminClient();

  const { data: products } = v.productIds.length
    ? await admin.from("products").select("id, slug").in("id", v.productIds)
    : { data: [] as { id: string; slug: string }[] };
  if ((products ?? []).length !== v.productIds.length) return { ok: false, message: "A style wasn't found." };

  let wasPrice: number | null = null;
  if (v.unitId) {
    const { data: unit } = await admin
      .from("units")
      .select("id, product_id, asking_price, status")
      .eq("id", v.unitId)
      .maybeSingle();
    if (!unit || !v.productIds.includes(unit.product_id)) return { ok: false, message: "That size wasn't found." };
    if (unit.status !== "available") return { ok: false, message: "That pair isn't for sale right now." };
    if (v.template === "price_drop") {
      const { data: change } = await admin
        .from("unit_price_changes")
        .select("old_price, new_price")
        .eq("unit_id", unit.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      const now = Number(unit.asking_price);
      if (!change || Number(change.old_price) <= now) {
        return { ok: false, message: "This pair hasn't had a price drop yet. Lower its price first." };
      }
      wasPrice = Number(change.old_price);
    }
  }

  const first = (products ?? []).find((p) => p.id === v.productIds[0]);
  const targetPath =
    v.targetPath || (v.template === "multi" ? "/shop" : first ? `/product/${first.slug}` : "/shop");

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = newStoryCode(attempt < 3 ? 5 : 6);
    const { data, error } = await admin
      .from("story_posts")
      .insert({
        code,
        template: v.template,
        headline: v.headline || null,
        product_ids: v.productIds,
        unit_ids: v.unitId ? [v.unitId] : [],
        target_path: targetPath,
        was_price: wasPrice,
        created_by: user?.id ?? null,
      })
      .select("id, code")
      .single();
    if (!error && data) {
      revalidatePath("/admin/stories");
      return { ok: true, id: data.id, code: data.code };
    }
    if (error?.code !== "23505") {
      console.error("[stories] create failed", error?.message);
      return { ok: false, message: "Couldn't save. Try again." };
    }
  }
  return { ok: false, message: "Couldn't make a link code. Try again." };
}

/** Hide a post from the list (its link keeps working). */
export async function archiveStoryPostAction(input: unknown): Promise<{ ok: boolean; message?: string }> {
  const parsed = z.object({ id: z.string().uuid(), archived: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Bad request." };
  await requireStaffPermission("manage_marketing");
  const { error } = await createSupabaseAdminClient()
    .from("story_posts")
    .update({ archived: parsed.data.archived })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: "Couldn't save. Try again." };
  revalidatePath("/admin/stories");
  return { ok: true };
}

export type ShareKitResult =
  | {
      ok: true;
      code: string;
      template: StoryPostRow["template"];
      /** Where the link opens. */
      targetPath: string;
      shortUrl: string;
      captions: Record<Platform, string>;
      /** Photos for the video (absolute URLs), cover first. */
      photos: string[];
      title: string;
      price: number | null;
    }
  | { ok: false; message: string };

/**
 * Everything the share sheet needs for a post: captions for Instagram and
 * TikTok and the photos for a short video. Public listing data only.
 */
export async function shareKitAction(input: unknown): Promise<ShareKitResult> {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Bad request." };
  await requireStaffPermission("manage_marketing");
  const admin = createSupabaseAdminClient();
  const { data: post } = await admin.from("story_posts").select("*").eq("id", parsed.data.id).maybeSingle();
  if (!post) return { ok: false, message: "Post not found." };

  const [content, shop, { data: products }, { data: units }] = await Promise.all([
    loadStoryContent(post),
    getShopSettings(),
    post.product_ids.length
      ? admin.from("products").select("id, hero_images").in("id", post.product_ids)
      : Promise.resolve({ data: [] as { id: string; hero_images: string[] | null }[] }),
    post.unit_ids.length
      ? admin.from("units").select("id, unit_photos").in("id", post.unit_ids)
      : Promise.resolve({ data: [] as { id: string; unit_photos: string[] | null }[] }),
  ]);

  const site = getSiteUrl();
  const abs = (p: string | null | undefined) => {
    const u = resolveImageUrl(p);
    return u ? new URL(u, site).toString() : null;
  };
  // One product: its unit photos then every hero photo. A drop: each style's cover.
  const raw =
    post.product_ids.length === 1
      ? [...(units ?? []).flatMap((u) => u.unit_photos ?? []), ...((products ?? [])[0]?.hero_images ?? [])]
      : post.product_ids.map((pid) => (products ?? []).find((p) => p.id === pid)?.hero_images?.[0]);
  const photos = [...new Set(raw.map(abs).filter((u): u is string => !!u))].slice(0, 6);

  const input2 = {
    pairs: content.pairs.map((p) => ({
      brand: p.brand,
      model: p.model,
      colorway: p.colorway,
      sizes: p.sizes,
      price: p.price,
      unit: p.unit ? { size: p.unit.size, grade: p.unit.grade } : null,
    })),
    headline: content.headline,
    wasPrice: content.wasPrice,
    shortUrl: content.shortUrl,
    shopName: shop.name,
    city: shop.cityLabel || shop.city,
    instagramHandle: shop.instagramHandle,
  };
  const first = content.pairs[0];
  return {
    ok: true,
    code: post.code,
    template: post.template,
    targetPath: post.target_path,
    shortUrl: content.shortUrl,
    captions: { instagram: buildCaption(input2, "instagram"), tiktok: buildCaption(input2, "tiktok") },
    photos,
    title:
      content.pairs.length === 1 && first
        ? pairName(first.brand, first.model)
        : content.headline || "New drop",
    price: first?.price ?? null,
  };
}
