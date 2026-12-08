"use server";

import { z } from "zod";
import { createSupabasePublicClient } from "@/lib/supabase/public";
import { sendInquiryAlert, sendInquiryConfirmation } from "@/lib/email/resend";
import { getSiteUrl } from "@/lib/env";
import type { ActionState } from "@/lib/actions/subscribe";
import { MAX_INQUIRY_PHOTOS } from "@/lib/constants";
import { isInquiryPhotoPath } from "@/lib/inquiry-photos";

const schema = z.object({
  type: z.enum(["sell", "trade", "contact"]),
  name: z.string().trim().min(1, "Name is required.").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  phone: z.string().trim().max(40).optional(),
  item: z.string().trim().max(500).optional(),
  askingPrice: z.coerce.number().positive().optional(),
  message: z.string().trim().max(2000).optional(),
  // Only server-issued `inquiries/<uuid>.jpg` paths (see inquiry-uploads.ts).
  photos: z
    .array(z.string().refine(isInquiryPhotoPath, "Invalid photo."))
    .max(MAX_INQUIRY_PHOTOS, `Up to ${MAX_INQUIRY_PHOTOS} photos.`)
    .transform((a) => [...new Set(a)]),
});

/** Persist a sell/trade offer or a contact message. Public-submittable. */
export async function submitInquiryAction(
  _prev: ActionState | null,
  formData: FormData,
): Promise<ActionState> {
  const parsed = schema.safeParse({
    type: formData.get("type"),
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone") || undefined,
    item: formData.get("item") || undefined,
    askingPrice: formData.get("askingPrice") || undefined,
    message: formData.get("message") || undefined,
    photos: formData.getAll("photos"),
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Please check the form." };
  }

  const { type, name, email, phone, item, askingPrice, message, photos } = parsed.data;
  const supabase = createSupabasePublicClient();
  const { error } = await supabase.from("inquiries").insert({
    type,
    name,
    email,
    phone: phone ?? null,
    item: item ?? null,
    asking_price: askingPrice ?? null,
    message: message ?? null,
    // Photos only make sense on sell/trade offers.
    photos: type === "contact" ? [] : photos,
  });

  if (error) {
    return { ok: false, message: "Something went wrong. Try again." };
  }

  // Alert the shop + confirm to the customer (best-effort; no-ops until Resend
  // is configured — the inquiry is already saved and shows in the admin Inbox).
  await Promise.all([
    sendInquiryAlert({
      type,
      name,
      email,
      phone: phone ?? null,
      item: item ?? null,
      askingPrice: askingPrice ?? null,
      message: message ?? null,
      photoCount: type === "contact" ? 0 : photos.length,
      adminUrl: `${getSiteUrl()}/admin/inquiries`,
    }),
    sendInquiryConfirmation({ to: email, name, kind: type }),
  ]);

  return {
    ok: true,
    message:
      type === "contact"
        ? "Message sent — we'll get back to you shortly."
        : "Offer received. We'll review and reach out with a number.",
  };
}
