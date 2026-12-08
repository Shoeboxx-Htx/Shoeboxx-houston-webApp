import "server-only";
import { createHash } from "node:crypto";
import { getServiceRoleKey, getSiteUrl } from "@/lib/env";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { encodeEmail, signEmail, verifyUnsubscribeToken } from "@/lib/email/unsubscribe-token";

/**
 * Signing secret: UNSUBSCRIBE_SECRET if set, otherwise derived from the
 * service-role key (so no extra setup is required). Changing either one
 * invalidates links in emails already sent.
 */
function secret(): string {
  const explicit = process.env.UNSUBSCRIBE_SECRET?.trim();
  if (explicit) return explicit;
  return createHash("sha256").update(`shoeboxx-unsubscribe:${getServiceRoleKey()}`).digest("hex");
}

function query(email: string): string {
  return `e=${encodeEmail(email)}&t=${signEmail(email, secret())}`;
}

/** Page link shown in the email footer (confirm with one click). */
export function unsubscribePageUrl(email: string): string {
  return `${getSiteUrl()}/unsubscribe?${query(email)}`;
}

/** RFC 8058 one-click endpoint for the List-Unsubscribe header. */
export function unsubscribeOneClickUrl(email: string): string {
  return `${getSiteUrl()}/api/unsubscribe?${query(email)}`;
}

export function verifyUnsubscribe(e?: string | null, t?: string | null): string | null {
  return verifyUnsubscribeToken(e, t, secret());
}

/** Add to the suppression list (idempotent). Returns false on DB error. */
export async function suppressEmail(
  email: string,
  source: "unsubscribe_link" | "one_click",
): Promise<boolean> {
  const { error } = await createSupabaseAdminClient()
    .from("email_suppressions")
    .upsert({ email: email.toLowerCase(), source }, { onConflict: "email", ignoreDuplicates: true });
  if (error) {
    console.error("[unsubscribe] suppress failed:", error.message);
    return false;
  }
  return true;
}

/**
 * Physical postal address for the campaign footer — required by CAN-SPAM in
 * every marketing email. Set SHOP_POSTAL_ADDRESS (street, city, state, ZIP or
 * a registered PO box). Null when not configured; campaigns refuse to send.
 */
export function getPostalAddress(): string | null {
  const a = process.env.SHOP_POSTAL_ADDRESS?.trim();
  return a ? a : null;
}
