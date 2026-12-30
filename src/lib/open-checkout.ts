import "server-only";
import { cookies } from "next/headers";
import { getStripe } from "@/lib/stripe";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { voidCreditHold } from "@/lib/credit/ledger";
import { RESERVATION_MINUTES } from "@/lib/constants";

/**
 * The checkout this browser has open. A pair is held while its buyer is on
 * Stripe's page; if they back out, the hold must end right away. Otherwise the
 * same shopper is told their own pair "just sold" for the next 30 minutes.
 */
const COOKIE = "sbx_checkout";

/** Remember the session we just sent this browser to. */
export async function rememberCheckout(sessionId: string): Promise<void> {
  (await cookies()).set(COOKIE, sessionId, {
    httpOnly: true,
    // Lax, not strict: it must be sent when Stripe links back to us.
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: RESERVATION_MINUTES * 60,
  });
}

/**
 * Close this browser's open checkout and put the pair back on sale. Safe by
 * construction: Stripe expires the session first (it refuses if the payment
 * went through), and only that session's own hold is released.
 * With `unitId`, only acts when the open checkout is for that pair.
 */
export async function closeOpenCheckout(unitId?: string): Promise<boolean> {
  const jar = await cookies();
  const id = jar.get(COOKIE)?.value;
  if (!id || !/^cs_[A-Za-z0-9_]{5,200}$/.test(id)) return false;
  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(id);
    const held = session.metadata?.unit_id;
    if (unitId && held !== unitId) return false;
    if (session.status === "complete") {
      jar.delete(COOKIE);
      return false;
    }
    if (session.status === "open") await stripe.checkout.sessions.expire(id);
    jar.delete(COOKIE);

    const holdId = session.metadata?.hold_id;
    if (held && holdId) {
      await voidCreditHold(session.metadata?.credit_entry_id);
      const { error } = await createSupabaseAdminClient().rpc("release_unit_hold", {
        p_unit_id: held,
        p_hold_id: holdId,
      });
      if (error) throw new Error(error.message);
    }
    return true;
  } catch (err) {
    // Not fatal: the hold still lapses on its own after 30 minutes.
    console.error("[checkout] couldn't close the open checkout:", err);
    return false;
  }
}
