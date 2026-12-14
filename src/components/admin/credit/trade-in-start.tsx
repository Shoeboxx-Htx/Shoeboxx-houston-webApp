"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { startCounterTradeInAction, startTradeInFromInquiryAction } from "@/lib/actions/admin-trade-ins";
import type { WaitingOffer } from "@/lib/queries/trade-ins";

const field = "rounded-md border border-input bg-background px-2 py-1.5 text-sm";

function go(router: ReturnType<typeof useRouter>, id?: string) {
  router.refresh();
  if (id) setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth" }), 400);
}

/** Sell/Trade offers from the website that don't have a trade-in yet. */
export function WaitingOffers({ offers }: { offers: WaitingOffer[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (offers.length === 0) return null;
  return (
    <section className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-medium text-foreground">New offers from the website</h2>
      <ul className="mt-2 divide-y divide-border text-sm">
        {offers.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span className="min-w-0">
              <span className="font-medium text-foreground">{o.name}</span>
              <span className="text-muted-foreground">
                {" "}· {o.type} · {o.item ?? "—"}
                {o.askingPrice != null && ` · asking ${o.askingPrice.toFixed(0)} USD`}
                {o.photoCount > 0 && ` · ${o.photoCount} photo${o.photoCount === 1 ? "" : "s"}`}
              </span>
            </span>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await startTradeInFromInquiryAction(o.id);
                  if (!res.ok) toast.error(res.message ?? "Failed.");
                  else go(router, res.id);
                })
              }
              className="rounded-md bg-primary px-3 py-1 text-xs font-medium text-primary-foreground disabled:opacity-60"
            >
              Make an offer
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Walk-in trade-in at the counter. */
export function CounterTradeIn() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [f, setF] = useState({ phone: "", email: "", name: "", item: "" });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await startCounterTradeInAction(f);
          if (!res.ok) {
            toast.error(res.message ?? "Failed.");
            return;
          }
          setF({ phone: "", email: "", name: "", item: "" });
          go(router, res.id);
        });
      }}
      className="rounded-xl border border-border bg-card p-4"
    >
      <h2 className="text-sm font-medium text-foreground">Walk-in trade-in</h2>
      <div className="mt-2 grid gap-2 sm:grid-cols-4">
        <input className={field} placeholder="Phone" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" />
        <input className={field} placeholder="Email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} type="email" />
        <input className={field} placeholder="Name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <input className={field} placeholder="What is it? (brand, model, size)" value={f.item} onChange={(e) => setF({ ...f, item: e.target.value })} required />
      </div>
      <button type="submit" disabled={pending} className="mt-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60">
        Start trade-in
      </button>
    </form>
  );
}
