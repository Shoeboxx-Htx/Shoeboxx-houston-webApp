"use server";

import { z } from "zod";
import {
  getShippingQuotes,
  loadSellableUnit,
  shipToSchema,
  type ShippingQuote,
} from "@/lib/shipping-rates";
import { allowPerHour } from "@/lib/rate-limit";

export type QuotesActionResult =
  | { ok: true; quotes: ShippingQuote[]; testRates: boolean }
  | { ok: false; error: string; field?: string };

const inputSchema = z.object({
  unitId: z.string().uuid(),
  to: shipToSchema,
  huntToken: z.string().max(80).optional(),
});

/**
 * Live shipping options for one pair to the buyer's address: the cheapest
 * carrier service per speed. Quotes are recomputed server-side at checkout,
 * so the buyer can't change a price in the browser.
 */
export async function getShippingQuotesAction(input: unknown): Promise<QuotesActionResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.message ?? "Check the address.", field: issue?.path.at(-1)?.toString() };
  }
  if (!(await allowPerHour("shipping_quote", 40))) {
    return { ok: false, error: "Too many shipping lookups. Try again in a bit, or choose pickup." };
  }
  const unit = await loadSellableUnit(parsed.data.unitId, parsed.data.huntToken);
  if (!unit) return { ok: false, error: "This pair isn't available anymore." };

  const res = await getShippingQuotes({
    to: parsed.data.to,
    category: unit.category,
    orderValueUsd: unit.priceUsd,
  });
  if (!res.ok) return res;
  return { ok: true, quotes: res.quotes, testRates: res.source === "fallback" };
}
