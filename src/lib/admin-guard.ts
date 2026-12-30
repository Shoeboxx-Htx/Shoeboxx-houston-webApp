import { revalidatePath, updateTag } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CATALOG_TAG } from "@/lib/queries/products";
import { can, getMyProfile } from "@/lib/auth/profile";
import type { StaffPermission } from "@/lib/constants";

/**
 * Ensure the caller is staff (owner or staff role) — customers can sign in too,
 * so "signed in" alone is not enough. RLS also enforces is_staff() at the DB;
 * this check makes non-staff calls fail loudly instead of silently matching 0
 * rows. Returns the request-scoped client.
 */
export async function requireAdmin() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Not authenticated");

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, permissions")
    .eq("id", user.id)
    .maybeSingle();
  const paused = (profile?.permissions as Record<string, unknown> | null)?.paused === true;
  if (profile?.role !== "owner" && (profile?.role !== "staff" || paused)) {
    throw new Error("Staff access required");
  }
  return supabase;
}

/**
 * requireAdmin() plus a specific staff permission (owner has all). Use in
 * server actions whose page is gated by requirePermission(), so the action
 * can't be called directly by staff who lack that permission.
 */
export async function requireStaffPermission(perm: StaffPermission) {
  const supabase = await requireAdmin();
  if (!can(await getMyProfile(), perm)) {
    throw new Error("You don't have permission to do that.");
  }
  return supabase;
}

/** Whether the caller may see/set private cost & sold prices. */
export async function canSeeFinancials(): Promise<boolean> {
  return can(await getMyProfile(), "view_financials");
}

/** Refresh the public catalog + admin views after a mutation (server actions only: the next page view is already fresh). */
export function refreshCaches() {
  updateTag(CATALOG_TAG);
  revalidatePath("/admin", "layout");
}
