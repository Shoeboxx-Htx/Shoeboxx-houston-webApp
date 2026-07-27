"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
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

// String-keyed so a partial set is valid; only known flags are ever read by
// has_perm() in the DB, so any stray keys are inert.
const permsSchema = z.record(z.string(), z.boolean());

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
  const { data: target } = await admin
    .from("profiles")
    .select("role")
    .eq("id", parsed.data.id)
    .maybeSingle();
  if (target?.role === "owner") return { ok: false, message: "Can't edit an owner account." };

  const { error } = await admin
    .from("profiles")
    .update({ permissions: parsed.data.permissions })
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
