"use server";

import { z } from "zod";
import { createSupabasePublicClient } from "@/lib/supabase/public";

export interface ActionState {
  ok: boolean;
  message: string;
}

const schema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
});

/** Capture a drop-alert subscriber. Idempotent on email (unique). */
export async function subscribeAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = schema.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid email." };
  }

  const supabase = createSupabasePublicClient();
  const { error } = await supabase
    .from("drop_subscribers")
    .insert({ email: parsed.data.email });

  // 23505 = unique violation -> already subscribed, which is a success for the user.
  if (error && error.code !== "23505") {
    return { ok: false, message: "Something went wrong. Try again." };
  }

  return { ok: true, message: "You're on the list. We'll hit you when heat drops." };
}
