"use client";

import { TradeInCard } from "@/components/admin/credit/trade-in-card";
import { TradeInQuote, type SavedQuote } from "@/components/admin/pricing/trade-in-quote";
import type { AdminTradeIn } from "@/lib/queries/trade-ins";

function savedQuote(s: unknown): SavedQuote | null {
  if (!s || typeof s !== "object") return null;
  const q = s as Partial<SavedQuote>;
  return typeof q.maxCash === "number" && typeof q.credit === "number" && typeof q.explanation === "string"
    ? { maxCash: q.maxCash, credit: q.credit, explanation: q.explanation, reason: q.reason, matchedProduct: q.matchedProduct }
    : null;
}

export function TradeInList({ items }: { items: AdminTradeIn[] }) {
  return (
    <ul className="space-y-3">
      {items.map((t) => (
        <TradeInCard
          key={t.id}
          t={t}
          suggestSlot={(apply) => <TradeInQuote tradeInId={t.id} saved={savedQuote(t.suggestion)} apply={apply} />}
        />
      ))}
    </ul>
  );
}
