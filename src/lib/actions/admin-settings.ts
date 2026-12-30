"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/admin-guard";
import { getMyProfile, isOwner } from "@/lib/auth/profile";
import { SHOP_SETTINGS_TAG, getShopSettings } from "@/lib/shop-settings";
import { escapeHtml, shell, tryGetResend } from "@/lib/email/resend";

type Result = { ok: boolean; message?: string };

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .refine((v) => v === "" || /^https:\/\/[^\s]+$/i.test(v), "Links must start with https://")
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const schema = z.object({
  name: z.string().trim().min(1, "Enter the shop name.").max(80),
  shortName: z.string().trim().min(1, "Enter a short name.").max(40),
  tagline: opt(200),
  cityLabel: z.string().trim().min(1).max(80),
  email: z.string().trim().email("Enter a valid email."),
  phone: opt(30),
  instagramUrl: httpsUrl,
  instagramHandle: opt(40),
  logoUrl: httpsUrl,
  street1: z.string().trim().max(120),
  street2: z.string().trim().max(120),
  city: z.string().trim().min(1, "Enter the city.").max(80),
  state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Use the 2-letter state (e.g. TX)."),
  zip: z
    .string()
    .trim()
    .refine((v) => v === "" || /^\d{5}(-\d{4})?$/.test(v), "Enter a 5-digit ZIP code."),
  hours: z.string().trim().max(300),
  timezone: z.string().trim().min(3).max(60),
  pickupPromise: z.string().trim().min(3, "Say how fast pickups are ready.").max(140),
  pickupHoldDays: z.coerce.number().int().min(1).max(90),
  salesTaxPercent: z.coerce.number().min(0).max(20),
  holdsEnabled: z.boolean(),
  holdDepositUsd: z.coerce.number().min(1).max(1000),
  holdHours: z.coerce.number().int().min(1).max(72),
  autoEmailsEnabled: z.boolean(),
  emailGapDays: z.coerce.number().int().min(7, "Leave at least 7 days between emails.").max(90),
});

export type ShopSettingsInput = z.input<typeof schema>;

/** Owner only: save the shop's settings (one row, id = 1). */
export async function saveShopSettings(input: ShopSettingsInput): Promise<Result> {
  const supabase = await requireAdmin();
  const profile = await getMyProfile();
  if (!isOwner(profile)) return { ok: false, message: "Only the owner can change shop settings." };

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const v = parsed.data;

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: v.timezone });
  } catch {
    return { ok: false, message: `Unknown time zone "${v.timezone}". Use one like America/Chicago.` };
  }
  if ((v.street1 && !v.zip) || (!v.street1 && v.zip)) {
    return { ok: false, message: "Enter both the street address and the ZIP code (pickup and shipping need both)." };
  }

  const { data, error } = await supabase
    .from("shop_settings")
    .update({
      updated_by: profile!.id,
      name: v.name,
      short_name: v.shortName,
      tagline: v.tagline ?? null,
      city_label: v.cityLabel,
      email: v.email,
      phone: v.phone ?? null,
      instagram_url: v.instagramUrl ?? null,
      instagram_handle: v.instagramHandle ?? null,
      logo_url: v.logoUrl ?? null,
      street1: v.street1,
      street2: v.street2,
      city: v.city,
      state: v.state,
      zip: v.zip,
      hours: v.hours,
      timezone: v.timezone,
      pickup_promise: v.pickupPromise,
      pickup_hold_days: v.pickupHoldDays,
      sales_tax_rate: Math.round(v.salesTaxPercent * 100) / 10000,
      holds_enabled: v.holdsEnabled,
      hold_deposit_usd: v.holdDepositUsd,
      hold_hours: v.holdHours,
      auto_emails_enabled: v.autoEmailsEnabled,
      email_gap_days: v.emailGapDays,
    })
    .eq("id", 1)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, message: error.message };
  if (!data) return { ok: false, message: "Settings row is missing — run migration 0020 first." };

  updateTag(SHOP_SETTINGS_TAG);
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved. The site uses the new settings now." };
}

/** Owner only: one test email to the owner's own login address. */
export async function sendTestEmail(): Promise<Result> {
  const profile = await getMyProfile();
  if (!isOwner(profile) || !profile?.email) return { ok: false, message: "Only the owner can do this." };
  const cfg = await tryGetResend();
  if (!cfg) return { ok: false, message: "Email isn't set up yet: add RESEND_API_KEY and RESEND_FROM_EMAIL." };
  const shop = await getShopSettings();
  try {
    const { error } = await cfg.resend.emails.send({
      from: cfg.from,
      replyTo: shop.email,
      to: profile.email,
      subject: `Test email from ${shop.name}`,
      html: shell(
        `<p style="color:#c9c9c9;line-height:1.6;">Email works. Customers will see messages from ${escapeHtml(cfg.from)}, and replies go to ${escapeHtml(shop.email)}.</p>`,
      ),
    });
    if (error) return { ok: false, message: `Resend said: ${error.message}` };
    return { ok: true, message: `Sent to ${profile.email}. Check spam too.` };
  } catch (err) {
    console.error("[email] test email failed:", err);
    return { ok: false, message: "Couldn't reach Resend. Try again." };
  }
}
