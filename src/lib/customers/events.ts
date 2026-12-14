import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { CustomerEventType } from "@/lib/constants";
import type { Json } from "@/lib/types/database";

export interface EventInput {
  type: CustomerEventType;
  customerId?: string | null;
  anonId?: string | null;
  productId?: string | null;
  unitId?: string | null;
  size?: string | null;
  brand?: string | null;
  query?: string | null;
  props?: Record<string, Json>;
}

/**
 * Log one interaction. Best-effort: a failure here never breaks the page or
 * the sale that triggered it.
 */
export async function logCustomerEvent(e: EventInput): Promise<void> {
  if (!e.customerId && !e.anonId) return;
  try {
    const { error } = await createSupabaseAdminClient()
      .from("customer_events")
      .insert({
        type: e.type,
        customer_id: e.customerId ?? null,
        anon_id: e.anonId ?? null,
        product_id: e.productId ?? null,
        unit_id: e.unitId ?? null,
        size: e.size?.slice(0, 20) ?? null,
        brand: e.brand?.slice(0, 60) ?? null,
        query: e.query?.slice(0, 120) ?? null,
        props: (e.props ?? {}) as Json,
      });
    if (error) console.warn("[events] insert failed:", error.message);
  } catch (err) {
    console.warn("[events] insert failed:", err);
  }
}
