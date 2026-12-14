"use client";

import { useState, useTransition } from "react";
import { Calculator } from "lucide-react";
import { toast } from "sonner";
import { quoteTradeInAction } from "@/lib/actions/admin-pricing";

export interface SavedQuote {
  maxCash: number;
  credit: number;
  explanation: string;
  reason?: string;
  matchedProduct?: string | null;
}

/** Trade-in offer calculator: max offer = predicted sale − margin − shelf time. */
export function TradeInQuote({
  tradeInId,
  saved,
  apply,
}: {
  tradeInId: string;
  saved: SavedQuote | null;
  apply: (cash: number) => void;
}) {
  const [pending, start] = useTransition();
  const [quote, setQuote] = useState<SavedQuote | null>(saved);

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const res = await quoteTradeInAction(tradeInId);
            if (!res.ok) {
              toast.error(res.message);
              return;
            }
            setQuote(res);
          })
        }
        className="inline-flex w-fit items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
      >
        <Calculator className="size-3.5" /> {pending ? "Calculating…" : "Calculate offer"}
      </button>
      {quote && (
        <div className="text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Max ${quote.maxCash} cash / ${quote.credit} credit</span>{" "}
          <button type="button" onClick={() => apply(quote.maxCash)} className="ml-1 rounded bg-primary px-1.5 py-0.5 text-[11px] font-medium text-primary-foreground">
            Use
          </button>
          <p>{quote.explanation}</p>
          {quote.reason && <p>{quote.reason}</p>}
          {quote.matchedProduct !== undefined && (
            <p>{quote.matchedProduct ? `Matched: ${quote.matchedProduct}` : "No matching style in the catalog — estimate is rough."}</p>
          )}
        </div>
      )}
    </div>
  );
}
