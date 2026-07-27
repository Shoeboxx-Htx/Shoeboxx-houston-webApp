import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppRole, StaffPermission } from "@/lib/constants";

export interface MyProfile {
  id: string;
  email: string | null;
  fullName: string | null;
  role: AppRole;
  permissions: Record<string, boolean>;
}

/** The signed-in user's profile (role + permissions), or null if not signed in. */
export async function getMyProfile(): Promise<MyProfile | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("profiles")
    .select("id, email, full_name, role, permissions")
    .eq("id", user.id)
    .maybeSingle();

  if (!data) {
    // Authenticated but no profile row yet — treat as customer.
    return { id: user.id, email: user.email ?? null, fullName: null, role: "customer", permissions: {} };
  }
  return {
    id: data.id,
    email: data.email,
    fullName: data.full_name,
    role: data.role,
    permissions: (data.permissions ?? {}) as Record<string, boolean>,
  };
}

export function isStaff(p: MyProfile | null): boolean {
  return !!p && (p.role === "owner" || p.role === "staff");
}

export function isOwner(p: MyProfile | null): boolean {
  return !!p && p.role === "owner";
}

/** Owner has every permission; staff must have the flag; customers none. */
export function can(p: MyProfile | null, perm: StaffPermission): boolean {
  if (!p) return false;
  if (p.role === "owner") return true;
  if (p.role === "staff") return p.permissions[perm] === true;
  return false;
}

/**
 * Page guard: redirect to the catalog unless the caller has the permission.
 * Use at the top of a gated admin page (the dashboard layout already ensures
 * the caller is staff).
 */
export async function requirePermission(perm: StaffPermission): Promise<void> {
  const profile = await getMyProfile();
  if (!can(profile, perm)) redirect("/admin");
}
