"use server";

import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { requireStaffPermission, refreshCaches } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { homeLayoutSchema, normalizeHomeLayout } from "@/lib/home-layout";
import { HOME_LAYOUT_TAG } from "@/lib/home-layout-server";

type Result = { ok: true; message: string } | { ok: false; message: string };

/**
 * Save the home page layout (owner, or staff with manage_marketing).
 * Validated with the same schema the storefront reads, then normalized so
 * what's stored is always complete.
 */
export async function saveHomeLayoutAction(input: unknown): Promise<Result> {
  const parsed = homeLayoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };

  const supabase = await requireStaffPermission("manage_marketing");
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const layout = normalizeHomeLayout(parsed.data);
  const admin = createSupabaseAdminClient();

  // Pairs named in the layout must exist (they may be sold out later; the
  // home page skips those on its own).
  const ids = [...new Set([...(layout.hero.productId ? [layout.hero.productId] : []), ...layout.rows.flatMap((r) => r.productIds)])];
  if (ids.length) {
    const { data } = await admin.from("products").select("id").in("id", ids);
    if ((data ?? []).length !== ids.length) return { ok: false, message: "One of the pairs wasn't found. Remove it and save again." };
  }

  const { error } = await admin
    .from("storefront_home")
    .upsert({ id: 1, layout, updated_by: user?.id ?? null }, { onConflict: "id" });
  if (error) {
    console.error("[home] save failed", error.message);
    return { ok: false, message: "Couldn't save. Has migration 0062 been run?" };
  }

  revalidateTag(HOME_LAYOUT_TAG, "max");
  revalidatePath("/");
  revalidatePath("/admin/home-page");
  return { ok: true, message: "Saved. The home page shows it now." };
}

/** Star or un-star a staff pick from the home page editor. */
export async function setStaffPickAction(input: unknown): Promise<Result> {
  const parsed = z.object({ id: z.string().uuid(), featured: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Bad request." };
  await requireStaffPermission("manage_marketing");
  const { error } = await createSupabaseAdminClient()
    .from("products")
    .update({ featured: parsed.data.featured })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: "Couldn't save. Try again." };
  refreshCaches();
  revalidatePath("/admin/home-page");
  return { ok: true, message: parsed.data.featured ? "Added to staff picks." : "Removed from staff picks." };
}
