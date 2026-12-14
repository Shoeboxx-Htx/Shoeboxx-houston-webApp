"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { answerTradeOfferAction } from "@/lib/actions/trade-offer";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

export function TradeOfferAnswer({
  token,
  status: initialStatus,
  choice: initialChoice,
  cash,
  credit,
  bonusPct,
}: {
  token: string;
  status: string;
  choice: "cash" | "credit" | null;
  cash: number | null;
  credit: number | null;
  bonusPct: number;
}) {
  const [status, setStatus] = useState(initialStatus);
  const [choice, setChoice] = useState(initialChoice);
  const [pending, start] = useTransition();

  const answer = (a: "cash" | "credit" | "decline") =>
    start(async () => {
      const res = await answerTradeOfferAction({ token, answer: a });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setStatus(res.status);
      if (a !== "decline") setChoice(a);
    });

  if (status === "accepted" || status === "completed") {
    const amount = choice === "credit" ? credit : cash;
    return (
      <div className="mt-8 rounded-lg border border-gold/50 bg-gold/10 p-5">
        <p className="font-display text-lg uppercase text-foreground">
          {status === "completed" ? "Done — thanks!" : "Deal. See you at the store."}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          You chose {choice === "credit" ? "store credit" : "cash"}
          {amount != null ? ` (${usd(amount)})` : ""}.
          {status === "accepted" && " Bring the pair in and we'll take care of the rest."}
        </p>
      </div>
    );
  }
  if (status === "declined") {
    return (
      <div className="mt-8 rounded-lg border border-border p-5 text-sm text-muted-foreground">
        No problem — you declined this offer. If you change your mind, reply to our email or DM us.
      </div>
    );
  }

  return (
    <div className="mt-8 grid gap-3">
      {credit != null && (
        <button
          type="button"
          disabled={pending}
          onClick={() => answer("credit")}
          className={cn(
            "rounded-lg border-2 border-gold bg-gold/10 px-5 py-4 text-left transition-opacity hover:opacity-90 disabled:opacity-60",
          )}
        >
          <span className="flex items-center justify-between gap-3">
            <span className="font-display text-sm uppercase tracking-widest text-foreground">Store credit</span>
            {cash != null && credit > cash && (
              <span className="rounded-full bg-gold px-2 py-0.5 font-display text-[10px] uppercase tracking-widest text-black">
                +{bonusPct}% more
              </span>
            )}
          </span>
          <span className="price mt-1 block text-3xl font-semibold tabular-nums text-gold">{usd(credit)}</span>
          <span className="mt-1 block text-xs text-muted-foreground">Spend it on any pair, online or in store.</span>
        </button>
      )}
      {cash != null && (
        <button
          type="button"
          disabled={pending}
          onClick={() => answer("cash")}
          className="rounded-lg border border-border px-5 py-4 text-left hover:border-foreground/40 disabled:opacity-60"
        >
          <span className="font-display text-sm uppercase tracking-widest text-foreground">Cash</span>
          <span className="price mt-1 block text-2xl font-semibold tabular-nums text-foreground">{usd(cash)}</span>
          <span className="mt-1 block text-xs text-muted-foreground">Paid when you drop it off.</span>
        </button>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => answer("decline")}
        className="mt-1 text-sm text-muted-foreground underline-offset-4 hover:underline disabled:opacity-60"
      >
        No thanks
      </button>
    </div>
  );
}
