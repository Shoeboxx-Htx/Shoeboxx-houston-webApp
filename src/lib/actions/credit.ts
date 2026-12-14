"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { customerIdForUser, safeCreditBalance } from "@/lib/credit/ledger";

/**
 * The signed-in shopper's spendable store credit, in cents (0 when signed
 * out or none). Called from the product page so the page itself can stay
 * cached for everyone.
 */
export async function getMyCreditAction(): Promise<{ spendableCents: number }> {
  const server = await createSupabaseServerClient();
  const {
    data: { user },
  } = await server.auth.getUser();
  if (!user) return { spendableCents: 0 };
  const customerId = await customerIdForUser(user.id);
  const balance = await safeCreditBalance(customerId);
  return { spendableCents: balance.spendableCents };
}
