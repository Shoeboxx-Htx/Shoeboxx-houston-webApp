"use server";

import { z } from "zod";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ActionState } from "@/lib/actions/subscribe";
import { identifyShopper } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";

const credsSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(8, "Password must be at least 8 characters."),
  redirectTo: z.string().optional(),
});

/** Same-site path only: "//host" and "/\host" are protocol-relative (off-site). */
function safeDest(dest?: string): string {
  return dest &&
    dest.startsWith("/") &&
    !dest.startsWith("//") &&
    !dest.startsWith("/\\") &&
    !dest.startsWith("/admin")
    ? dest
    : "/account";
}

/**
 * Customer signup. Creates an auto-confirmed account (service role) so it works
 * without email/SMTP set up, then signs the user in. A customer profile is
 * created by the DB trigger.
 */
export async function customerSignUp(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = credsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    redirectTo: formData.get("redirectTo") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { email, password } = parsed.data;

  const admin = createSupabaseAdminClient();
  const { error: createErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createErr) {
    if (/already|registered|exists/i.test(createErr.message)) {
      return { ok: false, message: "That email already has an account — sign in instead." };
    }
    return { ok: false, message: "Could not create account. Try again." };
  }

  const supabase = await createSupabaseServerClient();
  const { error: signErr } = await supabase.auth.signInWithPassword({ email, password });
  if (signErr) return { ok: false, message: "Account created — please sign in." };

  // Their customer record (made by the signup trigger) picks up this
  // browser's history. Opt-in is only ever set from their own unchecked box.
  try {
    const customerId = await identifyShopper({ email, source: "signup" });
    if (customerId && formData.get("emailOptIn") === "1") {
      await supabase.from("customers").update({ email_opt_in: true }).eq("id", customerId);
    }
    await logCustomerEvent({ type: "signup", customerId });
  } catch {
    /* profile linking is best-effort */
  }

  redirect(safeDest(parsed.data.redirectTo));
}

export async function customerSignIn(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = credsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    redirectTo: formData.get("redirectTo") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: "Enter your email and password." };
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  });
  if (error) return { ok: false, message: "Invalid email or password." };

  // Fold this browser's anonymous browsing/swipes into their profile.
  try {
    await identifyShopper({ email: parsed.data.email, source: "signup" });
  } catch {
    /* best-effort */
  }

  redirect(safeDest(parsed.data.redirectTo));
}

export async function customerSignOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/");
}
