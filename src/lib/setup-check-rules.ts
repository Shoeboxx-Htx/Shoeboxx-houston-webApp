/** Pure rules behind the setup check (no secrets, no network). */

export const webhookPath = "/api/webhooks/stripe";

/** Every event src/app/api/webhooks/stripe/route.ts handles. */
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.expired",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
] as const;

export function missingEvents(enabled: readonly string[]): string[] {
  return enabled.includes("*") ? [] : WEBHOOK_EVENTS.filter((e) => !enabled.includes(e));
}

export function keyMode(key: string | undefined): "test" | "live" | null {
  const k = key?.trim();
  if (!k) return null;
  return /^(sk|rk)_live_/.test(k) ? "live" : "test";
}

/** "Shop <orders@shop.com>" or "orders@shop.com" -> "shop.com". */
export function senderDomain(from: string): string | null {
  const m = from.trim().match(/<([^<>\s]+@[^<>\s]+)>$/) ?? from.trim().match(/^([^<>\s]+@[^<>\s]+)$/);
  return m ? m[1].split("@").pop()!.toLowerCase() : null;
}
