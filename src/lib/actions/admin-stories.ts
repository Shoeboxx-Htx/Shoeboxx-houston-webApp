"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { newStoryCode } from "@/lib/stories/codes";

export type StoryActionResult = { ok: true; id: string; code: string } | { ok: false; message: string };

const createSchema = z
  .object({
    template: z.enum(["single", "multi", "price_drop"]),
    productIds: z.array(z.string().uuid()).min(1).max(6),
    unitId: z.string().uuid().optional().nullable(),
    headline: z.string().trim().max(80).optional(),
    /** Optional: where the link sends people. Defaults to the product (or the shop for drops). */
    targetPath: z
      .string()
      .trim()
      .max(300)
      .regex(/^\/[A-Za-z0-9/_?=&%.-]*$/, "Use a path on this site, like /shop or /product/…")
      .optional()
      .or(z.literal("")),
  })
  .refine((v) => v.template === "multi" || v.productIds.length === 1, {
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

  const { data: products } = await admin.from("products").select("id, slug").in("id", v.productIds);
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
