"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { currentShopper } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";
import { normalizePhone } from "@/lib/customers/phone";
import { cleanSizeList } from "@/lib/sizes";
import type { ActionState } from "@/lib/actions/subscribe";

const schema = z.object({
  fullName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  shoeSizes: z.array(z.string().trim().max(12)).max(12),
  apparelSizes: z.array(z.string().trim().max(12)).max(12),
  emailOptIn: z.boolean(),
  smsOptIn: z.boolean(),
  personalize: z.boolean(),
  alertNewInSize: z.boolean(),
  alertPriceDrops: z.boolean(),
  /** "" = learn from when I browse. */
  sendHour: z.union([z.literal(""), z.coerce.number().int().min(8).max(21)]),
});

/**
 * A signed-in customer edits their own profile: name, phone, saved sizes and
 * opt-ins. Goes through RLS (customers_self_update), and the DB logs every
 * opt-in change (customer_consents).
 */
export async function updateMyProfileAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = schema.safeParse({
    fullName: formData.get("fullName") || undefined,
    phone: formData.get("phone") || undefined,
    shoeSizes: formData.getAll("shoeSizes").map(String),
    apparelSizes: formData.getAll("apparelSizes").map(String),
    emailOptIn: formData.get("emailOptIn") === "1",
    smsOptIn: formData.get("smsOptIn") === "1",
    personalize: formData.get("personalize") === "1",
    alertNewInSize: formData.get("alertNewInSize") === "1",
    alertPriceDrops: formData.get("alertPriceDrops") === "1",
    sendHour: String(formData.get("sendHour") ?? ""),
  });
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check your details." };

  const shopper = await currentShopper();
  if (!shopper.userId || !shopper.customerId) return { ok: false, message: "Sign in first." };

  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { ok: false, message: "Enter a valid phone number." };
  if (parsed.data.smsOptIn && !phone) return { ok: false, message: "Add a phone number to get texts." };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("customers")
    .update({
      full_name: parsed.data.fullName || null,
      phone,
      shoe_sizes: cleanSizeList(parsed.data.shoeSizes),
      apparel_sizes: cleanSizeList(parsed.data.apparelSizes),
      email_opt_in: parsed.data.emailOptIn,
      sms_opt_in: parsed.data.smsOptIn,
      personalize: parsed.data.personalize,
      alert_new_in_size: parsed.data.alertNewInSize,
      alert_price_drops: parsed.data.alertPriceDrops,
      preferred_send_hour: parsed.data.sendHour === "" ? null : parsed.data.sendHour,
    })
    .eq("id", shopper.customerId);
  if (error) {
    if (error.code === "23505") return { ok: false, message: "That phone number is on another account." };
    return { ok: false, message: "Could not save. Try again." };
  }
  await logCustomerEvent({ type: "profile_update", customerId: shopper.customerId });
  revalidatePath("/account");
  return { ok: true, message: "Saved." };
}
