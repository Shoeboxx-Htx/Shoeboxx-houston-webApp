import { revalidateTag, revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CATALOG_TAG } from "@/lib/queries/products";

/** Ensure a signed-in admin; RLS also enforces at the DB. Returns the client. */
export async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");
  return supabase;
}

/** Invalidate the public catalog + admin views after a mutation. */
export function refreshCaches() {
  revalidateTag(CATALOG_TAG, "max");
  revalidatePath("/admin");
}
