"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireStaffPermission } from "@/lib/admin-guard";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/customers/phone";
import { cleanSizeList, normalizeSize } from "@/lib/sizes";
import { upsertHuntEntry } from "@/lib/hunt/matching";

export interface CustomerActionResult {
  ok: boolean;
  message?: string;
  id?: string;
}

const contactSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email.").optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional(),
  fullName: z.string().trim().max(120).optional(),
  shoeSizes: z.array(z.string().trim().max(12)).max(12).default([]),
});

/**
 * Staff add a customer at the register (phone and/or email). Opt-ins can't be
 * set here: consent has to come from the customer (account page / forms).
 */
export async function createCustomerAction(input: unknown): Promise<CustomerActionResult> {
  const parsed = contactSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { ok: false, message: "Enter a valid phone number." };
  if (!phone && !parsed.data.email) return { ok: false, message: "Enter a phone number or email." };

  const supabase = await requireStaffPermission("manage_customers");
  const { data: id, error } = await createSupabaseAdminClient().rpc("upsert_customer", {
    p_email: parsed.data.email || null,
    p_phone: phone,
    p_name: parsed.data.fullName || null,
    p_source: "in_store",
  });
  if (error || !id) return { ok: false, message: "Could not save the customer." };

  const sizes = cleanSizeList(parsed.data.shoeSizes);
  if (sizes.length) await supabase.from("customers").update({ shoe_sizes: sizes }).eq("id", id);
  revalidatePath("/admin/customers");
  return { ok: true, id };
}

const updateSchema = z.object({
  id: z.string().uuid(),
  fullName: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(30).optional(),
  shoeSizes: z.array(z.string().trim().max(12)).max(12),
  apparelSizes: z.array(z.string().trim().max(12)).max(12),
  /** Staff may only turn opt-ins OFF (e.g. the customer asked in person). */
  emailOptOut: z.boolean().default(false),
  smsOptOut: z.boolean().default(false),
});

export async function updateCustomerAction(input: unknown): Promise<CustomerActionResult> {
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const phone = parsed.data.phone ? normalizePhone(parsed.data.phone) : null;
  if (parsed.data.phone && !phone) return { ok: false, message: "Enter a valid phone number." };

  const supabase = await requireStaffPermission("manage_customers");
  const { error } = await supabase
    .from("customers")
    .update({
      full_name: parsed.data.fullName || null,
      phone,
      shoe_sizes: cleanSizeList(parsed.data.shoeSizes),
      apparel_sizes: cleanSizeList(parsed.data.apparelSizes),
      ...(parsed.data.emailOptOut ? { email_opt_in: false } : {}),
      ...(parsed.data.smsOptOut ? { sms_opt_in: false } : {}),
    })
    .eq("id", parsed.data.id);
  if (error) {
    return {
      ok: false,
      message: error.code === "23505" ? "That phone number belongs to another customer." : error.message,
    };
  }
  revalidatePath(`/admin/customers/${parsed.data.id}`);
  return { ok: true };
}

export async function addCustomerNoteAction(input: unknown): Promise<CustomerActionResult> {
  const parsed = z
    .object({ id: z.string().uuid(), body: z.string().trim().min(1, "Write a note.").max(2000) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  const supabase = await requireStaffPermission("manage_customers");
  const { error } = await supabase
    .from("customer_notes")
    .insert({ customer_id: parsed.data.id, body: parsed.data.body });
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/admin/customers/${parsed.data.id}`);
  return { ok: true };
}

export async function deleteCustomerNoteAction(input: unknown): Promise<CustomerActionResult> {
  const parsed = z.object({ id: z.string().uuid(), customerId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false };
  const supabase = await requireStaffPermission("manage_customers");
  const { error } = await supabase.from("customer_notes").delete().eq("id", parsed.data.id);
  if (error) return { ok: false, message: error.message };
  revalidatePath(`/admin/customers/${parsed.data.customerId}`);
  return { ok: true };
}

const adminHuntSchema = z.object({
  customerId: z.string().uuid(),
  productId: z.string().uuid(),
  size: z.string().trim().max(20).optional(),
  conditionPref: z.enum(["any", "new", "used"]).default("any"),
  maxPrice: z.coerce.number().positive().max(100000).optional(),
});

/** Staff add a pair to a customer's Hunt List (e.g. asked at the register). */
export async function adminAddHuntAction(input: unknown): Promise<CustomerActionResult> {
  const parsed = adminHuntSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };
  await requireStaffPermission("manage_customers");
  const admin = createSupabaseAdminClient();
  const { data: c } = await admin.from("customers").select("email").eq("id", parsed.data.customerId).maybeSingle();
  if (!c) return { ok: false, message: "Customer not found." };
  const entry = await upsertHuntEntry({
    customerId: parsed.data.customerId,
    email: c.email,
    productId: parsed.data.productId,
    query: null,
    size: parsed.data.size ? normalizeSize(parsed.data.size) || null : null,
    conditionPref: parsed.data.conditionPref,
    maxPrice: parsed.data.maxPrice ?? null,
    source: "manual",
  });
  if (!entry) return { ok: false, message: "Could not add it." };
  revalidatePath(`/admin/customers/${parsed.data.customerId}`);
  return { ok: true, message: entry.updated ? "Updated their entry." : "Added to their Hunt List." };
}
