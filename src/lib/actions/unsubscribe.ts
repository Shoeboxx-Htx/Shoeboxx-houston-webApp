"use server";

import { suppressEmail, verifyUnsubscribe } from "@/lib/email/unsubscribe";
import type { ActionState } from "@/lib/actions/subscribe";

/** Confirm button on /unsubscribe. The signed token is re-verified here. */
export async function unsubscribeAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const e = formData.get("e");
  const t = formData.get("t");
  const email = verifyUnsubscribe(
    typeof e === "string" ? e : null,
    typeof t === "string" ? t : null,
  );
  if (!email) return { ok: false, message: "This unsubscribe link is invalid." };
  const ok = await suppressEmail(email, "unsubscribe_link");
  if (!ok) return { ok: false, message: "Something went wrong — please try again." };
  return { ok: true, message: `${email} is unsubscribed. You won't get any more marketing emails from us.` };
}
