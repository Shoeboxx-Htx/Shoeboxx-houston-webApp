"use client";

import { useState, useTransition } from "react";
import { Clock } from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/components/shop-provider";
import { createHoldCheckoutAction } from "@/lib/actions/hold";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

/** Local "YYYY-MM-DDTHH:mm" for a datetime-local input. */
function localInput(d: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * "Hold it for 24h": pay a deposit now, pay the rest at pickup (shop
 * settings). Shown under Buy Now when the owner turns holds on.
 */
export function HoldButton({ unitId, price }: { unitId: string; price: number }) {
  const shop = useShop();
  const [open, setOpen] = useState(false);
  const [when, setWhen] = useState("");
  const [pending, start] = useTransition();
  if (!shop.holdsEnabled) return null;
  const deposit = Math.min(shop.holdDepositUsd, price);
  const now = new Date();
  const max = new Date(now.getTime() + shop.holdHours * 3600 * 1000);

  return (
    <div className="mt-3">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-border px-4 py-3 text-sm text-foreground transition-colors hover:border-gold"
        >
          <Clock className="size-4 text-gold" /> Hold it {shop.holdHours} hours · {usd(deposit)} deposit
        </button>
      ) : (
        <div className="space-y-3 rounded-lg border border-border p-4 text-sm">
          <p className="text-foreground">
            Pay <b>{usd(deposit)}</b> now and we hold this pair for you for {shop.holdHours} hours. The deposit comes off the
            price when you pick it up. If you don&rsquo;t make it, the pair goes back on sale and the deposit isn&rsquo;t
            refunded.
          </p>
          <label className="block space-y-1">
            <span className="text-muted-foreground">When are you coming? (optional)</span>
            <input
              type="datetime-local"
              value={when}
              min={localInput(now)}
              max={localInput(max)}
              onChange={(e) => setWhen(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2"
            />
          </label>
          {shop.hours && <p className="text-xs text-muted-foreground">Store hours: {shop.hours}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await createHoldCheckoutAction({
                    unitId,
                    pickupAt: when ? new Date(when).toISOString() : undefined,
                  });
                  if (res.ok) window.location.href = res.url;
                  else toast.error(res.error);
                })
              }
              className="flex-1 rounded-lg bg-gold px-4 py-2.5 font-display text-sm uppercase tracking-widest text-black disabled:opacity-60"
            >
              {pending ? "…" : `Pay ${usd(deposit)} deposit`}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 text-muted-foreground">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
