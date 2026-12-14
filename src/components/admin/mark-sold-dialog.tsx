"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import { markUnitSoldInStore } from "@/lib/actions/admin-units";

export function MarkSoldDialog({
  unitId,
  size,
  askingPrice,
  onDone,
}: {
  unitId: string;
  size: string;
  askingPrice: number;
  onDone: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [buyer, setBuyer] = useState("");
  const [isPending, startTransition] = useTransition();

  const confirm = () =>
    startTransition(async () => {
      const res = await markUnitSoldInStore(unitId, price ? Number(price) : null, buyer || null);
      if (res.ok) {
        toast.success(`${size} marked sold in store.${res.message ? ` ${res.message}` : ""}`);
        setOpen(false);
        setPrice("");
        setBuyer("");
        onDone();
      } else {
        toast.error(res.message ?? "Could not mark sold.");
      }
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90">
        Sold
      </DialogTrigger>
      <DialogContent className="admin-theme sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Sold in store — {size}</DialogTitle>
        </DialogHeader>
        <div className="space-y-2">
          <label className="text-xs font-medium text-foreground">
            Sold price <span className="text-muted-foreground">(optional)</span>
          </label>
          <input
            type="number"
            inputMode="numeric"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={`Estimate: $${askingPrice.toLocaleString()}`}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm tabular-nums focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          <p className="text-xs text-muted-foreground">
            Leave blank and we&rsquo;ll record the asking price as an estimate —
            analytics keep confirmed and estimated revenue separate.
          </p>
          <label className="block pt-2 text-xs font-medium text-foreground">
            Buyer&rsquo;s phone or email <span className="text-muted-foreground">(optional)</span>
          </label>
          <input
            type="text"
            inputMode="email"
            value={buyer}
            onChange={(e) => setBuyer(e.target.value)}
            placeholder="(713) 555-0100"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
          <p className="text-xs text-muted-foreground">
            Saves the sale to their profile (sizes, history, VIP status). Doesn&rsquo;t sign them up for anything.
          </p>
        </div>
        <DialogFooter>
          <button
            onClick={confirm}
            disabled={isPending}
            className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {isPending ? "Saving…" : "Confirm sold"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
