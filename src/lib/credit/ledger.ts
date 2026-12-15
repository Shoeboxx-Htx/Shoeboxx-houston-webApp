import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CreditLedgerRow } from "@/lib/types/database-commerce";

/**
 * Store credit (0030). All movements go through SECURITY DEFINER functions
 * (service_role only); callers check who is asking before calling these.
 */

export interface CreditBalance {
  /** Sum of posted rows. */
  postedCents: number;
  /** What can be spent right now (posted minus open checkout holds). */
  spendableCents: number;
  /** Trade-in credit promised but not posted yet (pair not received). */
  pendingInCents: number;
}

const ZERO: CreditBalance = { postedCents: 0, spendableCents: 0, pendingInCents: 0 };

export async function getCreditBalance(customerId: string): Promise<CreditBalance> {
  const { data, error } = await createSupabaseAdminClient().rpc("credit_balance", {
    p_customer_id: customerId,
  });
  if (error) throw new Error(`credit_balance: ${error.message}`);
  const row = data?.[0];
  if (!row) return ZERO;
  return {
    postedCents: Number(row.posted_cents) || 0,
    spendableCents: Math.max(0, Number(row.spendable_cents) || 0),
    pendingInCents: Number(row.pending_in_cents) || 0,
  };
}

/** Same, but never throws (storefront display). */
export async function safeCreditBalance(customerId: string | null): Promise<CreditBalance> {
  if (!customerId) return ZERO;
  try {
    return await getCreditBalance(customerId);
  } catch (err) {
    console.error("[credit] balance read failed:", err);
    return ZERO;
  }
}

export async function getCreditHistory(customerId: string, limit = 50): Promise<CreditLedgerRow[]> {
  const { data, error } = await createSupabaseAdminClient()
    .from("credit_ledger")
    .select("*")
    .eq("customer_id", customerId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`credit history: ${error.message}`);
  return data ?? [];
}

/** Reserve up to maxCents for a checkout. Null when there's nothing to spend. */
export async function reserveCredit(opts: {
  customerId: string;
  maxCents: number;
  minutes: number;
  note?: string;
}): Promise<{ entryId: string; amountCents: number } | null> {
  const { data, error } = await createSupabaseAdminClient().rpc("reserve_credit", {
    p_customer_id: opts.customerId,
    p_max_cents: Math.floor(opts.maxCents),
    p_minutes: opts.minutes,
    p_note: opts.note ?? null,
  });
  if (error) throw new Error(`reserve_credit: ${error.message}`);
  const row = data?.[0];
  return row ? { entryId: row.entry_id, amountCents: row.amount_cents } : null;
}

/** Best-effort void of a pending row (never throws). */
export async function voidCreditHold(entryId: string | null | undefined): Promise<void> {
  if (!entryId) return;
  try {
    await createSupabaseAdminClient().rpc("void_credit_entry", { p_entry_id: entryId });
  } catch (err) {
    console.error(`[credit] void ${entryId} failed:`, err);
  }
}

/** Customer id behind a signed-in login, or null. */
export async function customerIdForUser(userId: string): Promise<string | null> {
  const { data } = await createSupabaseAdminClient()
    .from("customers")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();
  return data?.id ?? null;
}

export const centsToUsd = (c: number) => Math.round(c) / 100;
export const usdToCents = (n: number) => Math.round(n * 100);
