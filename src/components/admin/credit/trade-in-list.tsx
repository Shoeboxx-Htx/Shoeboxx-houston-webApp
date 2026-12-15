"use client";

import { TradeInCard } from "@/components/admin/credit/trade-in-card";
import type { AdminTradeIn } from "@/lib/queries/trade-ins";

export function TradeInList({ items }: { items: AdminTradeIn[] }) {
  return (
    <ul className="space-y-3">
      {items.map((t) => (
        <TradeInCard key={t.id} t={t} />
      ))}
    </ul>
  );
}
