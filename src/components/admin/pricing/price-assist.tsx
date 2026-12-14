"use client";

import { useState, useTransition } from "react";
import { Sparkles } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { setMarketCompAction, suggestDraftPriceAction, suggestUnitPriceAction } from "@/lib/actions/admin-pricing";
import type { ListingAnswer } from "@/lib/pricing/engine";

const field = "rounded-md border border-input bg-background px-2 py-1.5 text-sm tabular-nums";

function usd(n: number) {
  return `$${Math.round(n).toLocaleString()}`;
}

type DraftInput = Record<string, unknown>;

/**
 * "Suggest price": a range and a one-line reason from the store's sales,
 * demand and the market comp (Claude when set up, else the formula).
 * Either for a saved unit (unitId) or for a listing being added (getDraft).
 */
export function PriceAssist({
  unitId,
  initialComp,
  getDraft,
  onUse,
  className,
}: {
  unitId?: string;
  initialComp?: number | null;
  getDraft?: () => DraftInput;
  onUse: (price: number, suggestionId: string | null) => void;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [comp, setComp] = useState(initialComp != null ? String(initialComp) : "");
  const [answer, setAnswer] = useState<ListingAnswer | null>(null);

  const suggest = () =>
    start(async () => {
      if (unitId) {
        // Save the comp first so the suggestion uses it.
        const c = await setMarketCompAction({ unitId, comp: comp ? Number(comp) : null });
        if (!c.ok) {
          toast.error(c.message);
          return;
        }
      }
      const res = unitId
        ? await suggestUnitPriceAction(unitId)
        : await suggestDraftPriceAction({ ...(getDraft?.() ?? {}), marketComp: comp || undefined });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setAnswer(res);
    });

  return (
    <div className={cn("rounded-lg border border-dashed border-border p-2", className)}>
      <div className="flex flex-wrap items-center gap-2">
        <input
          className={cn(field, "w-32")}
          inputMode="decimal"
          placeholder="Market comp $"
          title="StockX / GOAT price for this size and condition (optional)"
          value={comp}
          onChange={(e) => setComp(e.target.value.replace(/[^0-9.]/g, ""))}
        />
        <button
          type="button"
          onClick={suggest}
          disabled={pending}
          className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
        >
          <Sparkles className="size-3.5" /> {pending ? "Thinking…" : "Suggest price"}
        </button>
      </div>
      {answer && (
        <div className="mt-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold tabular-nums text-foreground">{usd(answer.suggested)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              range {usd(answer.low)}–{usd(answer.high)} · {answer.confidence} confidence · ~{answer.expectedDaysToSell}d to sell
            </span>
            <button
              type="button"
              onClick={() => onUse(answer.suggested, answer.suggestionId)}
              className="rounded-md bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground"
            >
              Use {usd(answer.suggested)}
            </button>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {answer.reason}
            {answer.source === "rules" ? " · formula" : ""}
          </p>
          {answer.source === "claude" && answer.formula.suggested !== answer.suggested && (
            <p className="text-[11px] text-muted-foreground">Formula alone: {usd(answer.formula.suggested)} ({answer.formula.reason})</p>
          )}
        </div>
      )}
    </div>
  );
}
