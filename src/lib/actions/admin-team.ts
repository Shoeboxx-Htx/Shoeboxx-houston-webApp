"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { STAFF_PERMISSIONS } from "@/lib/constants";
import { HIDEABLE_PAGES } from "@/lib/admin-nav";
type Result = { ok: boolean; message?: string };

/** Confirm the caller is the owner (account management is owner-only). */
async function requireOwner(): Promise<
  { ok: true; userId: string } | { ok: false; message: string }
> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Not authenticated." };
  const { data } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  if (data?.role !== "owner") return { ok: false, message: "Owner access required." };
  return { ok: true, userId: user.id };
}

// Only known flags are kept (stray keys are dropped). `paused` is not set
// here: it has its own action, so saving permissions never un-pauses anyone.
const permsSchema = z
  .record(z.string(), z.boolean())
  .transform((r) =>
    Object.fromEntries(STAFF_PERMISSIONS.map((p) => [p, r[p] === true])) as Record<string, boolean>,
  );

const createSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8, "Password must be at least 8 characters."),
  fullName: z.string().trim().max(120).optional(),
  permissions: permsSchema.default({}),
});

export async function createStaff(input: unknown): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { email, password, fullName, permissions } = parsed.data;

  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error || !data.user) {
    return { ok: false, message: error?.message ?? "Could not create account." };
  }
  const { error: pErr } = await admin.from("profiles").upsert(
    { id: data.user.id, email, full_name: fullName ?? null, role: "staff", permissions },
    { onConflict: "id" },
  );
  if (pErr) {
    await admin.auth.admin.deleteUser(data.user.id); // roll back
    return { ok: false, message: pErr.message };
  }
  revalidatePath("/admin/team");
  return { ok: true };
}

const updateSchema = z.object({
  id: z.string().uuid(),
  permissions: permsSchema,
});

export async function updateStaffPermissions(input: unknown): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };

  const admin = createSupabaseAdminClient();
  // Never modify an owner via this path.
  const target = await staffTarget(parsed.data.id);
  if (!target.ok) return target;

  const { error } = await admin
    .from("profiles")
    .update({ permissions: { ...parsed.data.permissions, paused: target.paused } })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/team");
  return { ok: true };
}

export async function deleteStaff(id: string): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = z.string().uuid().safeParse(id);
  if (!parsed.success) return { ok: false, message: "Invalid id." };
  if (parsed.data === gate.userId) return { ok: false, message: "You can't delete your own account." };

  const admin = createSupabaseAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("role")
    .eq("id", parsed.data)
    .maybeSingle();
  if (target?.role === "owner") return { ok: false, message: "Can't delete an owner account." };

  const { error } = await admin.auth.admin.deleteUser(parsed.data); // cascades profile
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/team");
  return { ok: true };
}

/** A staff (never owner) profile, with whether it's paused. */
async function staffTarget(
  id: string,
): Promise<{ ok: true; paused: boolean; permissions: Record<string, boolean> } | { ok: false; message: string }> {
  const { data } = await createSupabaseAdminClient()
    .from("profiles")
    .select("role, permissions")
    .eq("id", id)
    .maybeSingle();
  if (!data) return { ok: false, message: "Account not found." };
  if (data.role !== "staff") return { ok: false, message: "Can't change an owner account." };
  const permissions = (data.permissions ?? {}) as Record<string, boolean>;
  return { ok: true, paused: permissions.paused === true, permissions };
}

const pauseSchema = z.object({ id: z.string().uuid(), paused: z.boolean() });

/**
 * Pause or resume a staff account without deleting it. Paused: the login is
 * banned (no new sessions) and the database stops treating them as staff
 * right away (0061), so even an open tab loses access on its next request.
 */
export async function setStaffPaused(input: unknown): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = pauseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  if (parsed.data.id === gate.userId) return { ok: false, message: "You can't pause yourself." };
  const target = await staffTarget(parsed.data.id);
  if (!target.ok) return target;

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ permissions: { ...target.permissions, paused: parsed.data.paused } })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  // ~100 years = until resumed. "none" lifts the ban.
  const { error: banErr } = await admin.auth.admin.updateUserById(parsed.data.id, {
    ban_duration: parsed.data.paused ? "876000h" : "none",
  });
  if (banErr) return { ok: false, message: banErr.message };
  revalidatePath("/admin/team");
  return { ok: true };
}

const passwordSchema = z.object({
  id: z.string().uuid(),
  password: z.string().min(8, "Password must be at least 8 characters.").max(72),
});

/** Owner sets a new temporary password for a staff member. */
export async function resetStaffPassword(input: unknown): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = passwordSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  const target = await staffTarget(parsed.data.id);
  if (!target.ok) return target;
  const { error } = await createSupabaseAdminClient().auth.admin.updateUserById(parsed.data.id, {
    password: parsed.data.password,
  });
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

const nameSchema = z.object({ id: z.string().uuid(), fullName: z.string().trim().max(120) });

export async function renameStaff(input: unknown): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = nameSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const target = await staffTarget(parsed.data.id);
  if (!target.ok) return target;
  const { error } = await createSupabaseAdminClient()
    .from("profiles")
    .update({ full_name: parsed.data.fullName || null })
    .eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath("/admin/team");
  return { ok: true };
}

const hiddenSchema = z.object({
  hidden: z.array(z.string()).max(40),
});

/** Menu pages switched off for the whole shop (menu only; permissions still apply). */
export async function setHiddenPages(input: unknown): Promise<Result> {
  const gate = await requireOwner();
  if (!gate.ok) return gate;
  const parsed = hiddenSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid input." };
  const allowed = new Set(HIDEABLE_PAGES.map((p) => p.id));
  const hidden = [...new Set(parsed.data.hidden.filter((h) => allowed.has(h)))];
  const { error } = await createSupabaseAdminClient()
    .from("shop_settings")
    .update({ admin_hidden_pages: hidden, updated_by: gate.userId })
    .eq("id", 1);
  if (error) {
    return {
      ok: false,
      message: /admin_hidden_pages/.test(error.message)
        ? "Run the latest database update first (Settings → Setup check)."
        : error.message,
    };
  }
  revalidatePath("/admin", "layout");
  return { ok: true };
}
