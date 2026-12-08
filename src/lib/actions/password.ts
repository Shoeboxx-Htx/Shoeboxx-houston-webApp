"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendPasswordResetEmail } from "@/lib/email/resend";
import { getSiteUrl } from "@/lib/env";
import { getMyProfile, isStaff } from "@/lib/auth/profile";
import type { ActionState } from "@/lib/actions/subscribe";

/** Max reset emails per address in the window (silently capped beyond). */
const RESET_LIMIT = 3;
const RESET_WINDOW_MIN = 15;

// Same answer whether or not the account exists (no account enumeration).
const SENT_MESSAGE =
  "If there's an account for that email, a reset link is on its way. Check your inbox (and spam) — it expires in 1 hour.";

const requestSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
});

/**
 * Email a one-time password-reset link. The link is generated server-side
 * (service role) and sent through Resend rather than Supabase's built-in
 * mailer, which only delivers to project team members without custom SMTP.
 */
export async function requestPasswordReset(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = requestSchema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Enter a valid email." };
  }
  const { email } = parsed.data;
  const admin = createSupabaseAdminClient();

  // Throttle per address.
  const since = new Date(Date.now() - RESET_WINDOW_MIN * 60_000).toISOString();
  const { count } = await admin
    .from("auth_email_throttle")
    .select("id", { count: "exact", head: true })
    .eq("email", email)
    .eq("kind", "password_reset")
    .gte("created_at", since);
  if ((count ?? 0) >= RESET_LIMIT) return { ok: true, message: SENT_MESSAGE };

  await admin.from("auth_email_throttle").insert({ email, kind: "password_reset" });
  // Opportunistic cleanup of old throttle rows.
  await admin
    .from("auth_email_throttle")
    .delete()
    .lt("created_at", new Date(Date.now() - 24 * 3600_000).toISOString());

  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  const tokenHash = data?.properties?.hashed_token;
  if (error || !tokenHash) {
    // Most commonly: no account with that email. Don't reveal it.
    if (error && !/not found|no user/i.test(error.message)) {
      console.error("[password] generateLink failed:", error.message);
    }
    return { ok: true, message: SENT_MESSAGE };
  }

  const url = `${getSiteUrl()}/reset-password?token_hash=${encodeURIComponent(tokenHash)}`;
  await sendPasswordResetEmail({ to: email, url });
  return { ok: true, message: SENT_MESSAGE };
}

const passwordField = z.string().min(8, "Password must be at least 8 characters.").max(72);

const updateSchema = z
  .object({
    tokenHash: z.string().min(10).max(200).optional(),
    currentPassword: z.string().max(200).optional(),
    password: passwordField,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords don't match.",
    path: ["confirm"],
  });

/**
 * Set a new password, either:
 *  - from an emailed reset link (tokenHash): verify the one-time token, then
 *    update. The token is consumed only here, on submit — never on page load —
 *    so email link scanners that pre-open links can't burn it; or
 *  - while signed in: confirm the current password first.
 * Then sign out other sessions and send the user where they belong.
 */
export async function updatePassword(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = updateSchema.safeParse({
    tokenHash: formData.get("tokenHash") || undefined,
    currentPassword: formData.get("currentPassword") || undefined,
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const { tokenHash, currentPassword, password } = parsed.data;
  const supabase = await createSupabaseServerClient();

  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    if (error) {
      return {
        ok: false,
        message: "This reset link is invalid or has expired. Request a new one.",
      };
    }
  } else {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) {
      return { ok: false, message: "Your session expired. Sign in again, or reset by email." };
    }
    if (!currentPassword) return { ok: false, message: "Enter your current password." };
    const { error } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (error) return { ok: false, message: "Current password is incorrect." };
  }

  const { error: updErr } = await supabase.auth.updateUser({ password });
  if (updErr) {
    if (/different|same/i.test(updErr.message)) {
      return { ok: false, message: "Choose a password different from your old one." };
    }
    if (/weak|pwned|leaked/i.test(updErr.message)) {
      return { ok: false, message: "That password is too common. Pick a stronger one." };
    }
    return { ok: false, message: "Could not update your password. Try again." };
  }

  // Anyone else signed in with the old password gets kicked out.
  try {
    await supabase.auth.signOut({ scope: "others" });
  } catch {
    /* best-effort */
  }

  const profile = await getMyProfile();
  redirect(isStaff(profile) ? "/admin" : "/account?password=updated");
}
