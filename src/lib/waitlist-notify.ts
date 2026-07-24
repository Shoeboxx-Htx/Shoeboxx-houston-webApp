import type { createSupabaseServerClient } from "@/lib/supabase/server";
import { sendBackInStock } from "@/lib/email/resend";
import { getSiteUrl } from "@/lib/env";

type Client = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/**
 * When a new available unit is added to an existing product, alert any open
 * waitlist entries that match (same size, or any-size entries). Emails are
 * best-effort (Resend may be unconfigured); only successfully-emailed entries
 * are marked notified so they can still be reached once email is configured.
 * Returns how many matched and how many were actually alerted.
 */
export async function notifyWaitlistForNewUnit(
  supabase: Client,
  productId: string,
  size: string,
): Promise<{ matched: number; sent: number }> {
  const { data: entries } = await supabase
    .from("waitlist_entries")
    .select("id, email, size")
    .eq("product_id", productId)
    .is("notified_at", null);

  const matches = (entries ?? []).filter((e) => !e.size || e.size === size);
  if (matches.length === 0) return { matched: 0, sent: 0 };

  const { data: product } = await supabase
    .from("products")
    .select("brand, model, colorway, slug")
    .eq("id", productId)
    .maybeSingle();
  if (!product) return { matched: matches.length, sent: 0 };

  const title = product.colorway
    ? `${product.brand} ${product.model} "${product.colorway}"`
    : `${product.brand} ${product.model}`;
  const url = `${getSiteUrl()}/product/${product.slug}`;

  const results = await Promise.all(
    matches.map(async (m) => ({
      id: m.id,
      sent: await sendBackInStock({ to: m.email, productTitle: title, size: m.size, url }),
    })),
  );

  const sentIds = results.filter((r) => r.sent).map((r) => r.id);
  if (sentIds.length > 0) {
    await supabase
      .from("waitlist_entries")
      .update({ notified_at: new Date().toISOString() })
      .in("id", sentIds);
  }

  return { matched: matches.length, sent: sentIds.length };
}
