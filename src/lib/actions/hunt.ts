"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { currentShopper, identifyShopper } from "@/lib/customers/identity";
import { logCustomerEvent } from "@/lib/customers/events";
import { allowPerHour } from "@/lib/rate-limit";
import { upsertHuntEntry } from "@/lib/hunt/matching";
import { normalizeSize } from "@/lib/sizes";
import { HUNT_CONDITION_PREFS } from "@/lib/constants";

export interface HuntActionResult {
  ok: boolean;
  message: string;
  /** The shopper must give an email first. */
  needEmail?: boolean;
}

const joinSchema = z
  .object({
    productId: z.string().uuid().optional(),
    query: z.string().trim().min(2).max(120).optional(),
    size: z.string().trim().max(20).optional(),
    conditionPref: z.enum(HUNT_CONDITION_PREFS).default("any"),
    maxPrice: z.coerce.number().positive().max(100000).optional(),
    email: z.string().trim().toLowerCase().email("Enter a valid email.").optional(),
    emailOptIn: z.boolean().default(false),
    source: z.enum(["product_page", "sold_page", "search", "account"]).default("product_page"),
  })
  .refine((v) => !!v.productId || !!v.query, { message: "Pick a pair." });

export type JoinHuntInput = z.input<typeof joinSchema>;

/**
 * Join the Hunt List for a style + size (or a search with no results). Known
 * shoppers join in one tap; new ones give an email (an account isn't needed).
 */
export async function joinHuntListAction(input: JoinHuntInput): Promise<HuntActionResult> {
  const parsed = joinSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  const j = parsed.data;
  if (!(await allowPerHour("hunt_join", 30))) {
    return { ok: false, message: "Too many requests. Try again in a bit." };
  }

  let shopper = await currentShopper();
  let customerId = shopper.customerId;
  let email = shopper.email;
  if (j.email && (!customerId || !email)) {
    customerId = await identifyShopper({ email: j.email, source: "hunt_list" });
    email = j.email;
    shopper = { ...shopper, customerId };
  }
  if (!customerId) return { ok: false, needEmail: true, message: "Enter your email so we can reach you." };

  const admin = createSupabaseAdminClient();
  if (j.productId) {
    const { data: product } = await admin.from("products").select("id, brand, status").eq("id", j.productId).maybeSingle();
    if (!product || product.status === "draft") return { ok: false, message: "That pair isn't available to hunt." };
  }

  const size = j.size ? normalizeSize(j.size) || null : null;
  const entry = await upsertHuntEntry({
    customerId,
    email: email ?? null,
    productId: j.productId ?? null,
    query: j.query ?? null,
    size,
    conditionPref: j.conditionPref,
    maxPrice: j.maxPrice ?? null,
    source: j.source,
  });
  if (!entry) return { ok: false, message: "Something went wrong. Try again." };

  // Only an explicit, unchecked-by-default box opts them in to marketing.
  if (j.emailOptIn) await admin.from("customers").update({ email_opt_in: true }).eq("id", customerId);

  await logCustomerEvent({
    type: "hunt_join",
    customerId,
    anonId: shopper.anonId,
    productId: j.productId ?? null,
    size,
    query: j.query ?? null,
    props: { source: j.source, condition: j.conditionPref, max: j.maxPrice ?? null },
  });
  if (shopper.userId) revalidatePath("/account");
  return {
    ok: true,
    message: entry.updated
      ? "Updated. You're still on the Hunt List for this one."
      : `You're on the Hunt List${size ? ` for size ${size}` : ""}. If it lands, you get first dibs before it goes public.`,
  };
}

export interface HuntContext {
  identified: boolean;
  /** "m•••@gmail.com" — enough to recognise, nothing more. */
  emailHint: string | null;
  sizes: string[];
  /** Sizes of this style they're already hunting. */
  huntingSizes: string[];
}

function maskEmail(email: string | null): string | null {
  if (!email) return null;
  const [user, domain] = email.split("@");
  return `${user.slice(0, 1)}•••@${domain}`;
}

/** Lets a cached product page personalize the size chips on the client. */
export async function huntContextAction(productId?: string): Promise<HuntContext> {
  const shopper = await currentShopper();
  if (!shopper.customerId) return { identified: false, emailHint: null, sizes: [], huntingSizes: [] };
  const admin = createSupabaseAdminClient();
  const { data: c } = await admin
    .from("customers")
    .select("email, shoe_sizes, apparel_sizes")
    .eq("id", shopper.customerId)
    .maybeSingle();
  let huntingSizes: string[] = [];
  if (productId && z.string().uuid().safeParse(productId).success) {
    const { data } = await admin
      .from("waitlist_entries")
      .select("size")
      .eq("customer_id", shopper.customerId)
      .eq("product_id", productId)
      .eq("status", "open");
    huntingSizes = (data ?? []).map((e) => e.size ?? "any");
  }
  return {
    identified: !!c?.email,
    emailHint: maskEmail(c?.email ?? null),
    sizes: [...(c?.shoe_sizes ?? []), ...(c?.apparel_sizes ?? [])],
    huntingSizes,
  };
}

const editSchema = z.object({
  id: z.string().uuid(),
  cancel: z.boolean().default(false),
  maxPrice: z.coerce.number().positive().max(100000).nullable().optional(),
  conditionPref: z.enum(HUNT_CONDITION_PREFS).optional(),
});

/** Account page: edit or cancel one of MY entries. */
export async function editMyHuntAction(input: z.input<typeof editSchema>): Promise<HuntActionResult> {
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Invalid request." };
  const shopper = await currentShopper();
  if (!shopper.customerId) return { ok: false, message: "Sign in first." };

  const admin = createSupabaseAdminClient();
  const patch = parsed.data.cancel
    ? { status: "cancelled" as const }
    : {
        ...(parsed.data.maxPrice !== undefined ? { max_price: parsed.data.maxPrice } : {}),
        ...(parsed.data.conditionPref ? { condition_pref: parsed.data.conditionPref } : {}),
      };
  const { data, error } = await admin
    .from("waitlist_entries")
    .update(patch)
    .eq("id", parsed.data.id)
    .eq("customer_id", shopper.customerId) // only their own
    .eq("status", "open")
    .select("id")
    .maybeSingle();
  if (error || !data) return { ok: false, message: "Couldn't update that entry." };
  revalidatePath("/account");
  return { ok: true, message: parsed.data.cancel ? "Removed from your Hunt List." : "Updated." };
}
