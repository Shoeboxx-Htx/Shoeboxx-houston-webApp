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

/** Owner paused this staff account (0060): no admin access until resumed. */
export function isPaused(p: Pick<MyProfile, "role" | "permissions"> | null): boolean {
  return !!p && p.role === "staff" && p.permissions.paused === true;
}

export function isStaff(p: MyProfile | null): boolean {
  return !!p && (p.role === "owner" || (p.role === "staff" && !isPaused(p)));
}

export function isOwner(p: MyProfile | null): boolean {
  return !!p && p.role === "owner";
}

/** Owner has every permission; staff must have the flag; customers none. */
export function can(p: MyProfile | null, perm: StaffPermission): boolean {
  if (!p) return false;
  if (p.role === "owner") return true;
  if (p.role === "staff") return !isPaused(p) && p.permissions[perm] === true;
  return false;
}

/** Seeing products is implied by selling or editing them (0060). */
export const INVENTORY_VIEW_PERMS: StaffPermission[] = ["view_inventory", "manage_inventory", "mark_sold"];

export function canAny(p: MyProfile | null, perms: readonly StaffPermission[]): boolean {
  return perms.some((perm) => can(p, perm));
}

/** Page guard for the Products list, Scan, RFID and a pair's page. */
export async function requireInventoryView(): Promise<MyProfile> {
  const profile = await getMyProfile();
  if (!profile || !canAny(profile, INVENTORY_VIEW_PERMS)) redirect("/admin");
  return profile;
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
