"use server";

import { z } from "zod";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import type { ActionState } from "@/lib/actions/subscribe";

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  productId: z.string().uuid(),
  size: z.string().trim().optional(),
});

/**
 * Join the waitlist for a product (optionally a specific size). When admin
 * later adds a matching available unit, a Resend notification fires (Phase 5).
 */
export async function joinWaitlistAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    productId: formData.get("productId"),
    size: formData.get("size") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = createSupabasePublicClient();
  const { error } = await supabase.from("waitlist_entries").insert({
    email: parsed.data.email,
    product_id: parsed.data.productId,
    size: parsed.data.size ?? null,
  });

  if (error) {
    return { ok: false, message: "Something went wrong. Try again." };
  }
  return {
    ok: true,
    message: "You're on the list. If it comes back in your size, you'll be first to know.",
  };
}
