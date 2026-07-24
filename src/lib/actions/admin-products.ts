"use server";

import { z } from "zod";
import { revalidateTag, revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CATALOG_TAG } from "@/lib/queries/products";
import { PRODUCT_STATUSES } from "@/lib/constants";

export interface AdminResult {
  ok: boolean;
  message?: string;
}

/** Ensure there's a signed-in admin; RLS also enforces this at the DB. */
async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return supabase;
}

function refreshCaches() {
  revalidateTag(CATALOG_TAG, "max");
  revalidatePath("/admin");
}

export async function setProductStatus(
  id: string,
  status: string,
): Promise<AdminResult> {
  const parsed = z
    .object({ id: z.string().uuid(), status: z.enum(PRODUCT_STATUSES) })
    .safeParse({ id, status });
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("products")
    .update({ status: parsed.data.status })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };

  refreshCaches();
  return { ok: true };
}

export async function setProductFeatured(
  id: string,
  featured: boolean,
): Promise<AdminResult> {
  const parsed = z
    .object({ id: z.string().uuid(), featured: z.boolean() })
    .safeParse({ id, featured });
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  const supabase = await requireAdmin();
  const { error } = await supabase
    .from("products")
    .update({ featured: parsed.data.featured })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };

  refreshCaches();
  return { ok: true };
}
