"use client";

import { useState, useTransition } from "react";
import { Store, Truck, PenLine } from "lucide-react";
import { cn } from "@/lib/utils";
import { THREE_DS_THRESHOLD_USD } from "@/lib/constants";
import { shopAddressLine } from "@/lib/shop";
import { useShop, useStoreFeatures } from "@/components/shop-provider";
import { getShippingQuotesAction } from "@/lib/actions/shipping";
import type { ShipTo, ShippingQuote } from "@/lib/shipping-rates";

export type Delivery =
  | { method: "pickup" }
  | { method: "ship"; to: ShipTo | null; quote: ShippingQuote | null };

const SPEED_LABELS: Record<ShippingQuote["speed"], string> = {
  overnight: "Overnight",
  express: "2-day",
  standard: "Standard",
  economy: "Economy",
};

const EMPTY: ShipTo = { name: "", street1: "", street2: "", city: "", state: "TX", zip: "" };

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

/**
 * How the buyer gets the pair. Pickup is always offered, listed first and
 * pitched as the fastest way to get it; shipping shows live carrier rates for
 * the buyer's address, one option per speed.
 */
export function DeliveryPicker({
  unitId,
  price,
  value,
  onChange,
  huntToken,
}: {
  unitId: string;
  price: number;
  value: Delivery;
  onChange: (d: Delivery) => void;
  huntToken?: string;
}) {
  const [form, setForm] = useState<ShipTo>(value.method === "ship" && value.to ? value.to : EMPTY);
  const [quotes, setQuotes] = useState<ShippingQuote[] | null>(null);
  const [testRates, setTestRates] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const shop = useShop();
  const address = shopAddressLine(shop);
  const { shipping: canShip } = useStoreFeatures();

  const set = (k: keyof ShipTo) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: k === "state" ? e.target.value.toUpperCase().slice(0, 2) : e.target.value }));

  const getRates = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const res = await getShippingQuotesAction({ unitId, to: form, huntToken });
      if (!res.ok) {
        setQuotes(null);
        setError(res.error);
        return;
      }
      setQuotes(res.quotes);
      setTestRates(res.testRates);
      // Pre-select the cheapest option.
      onChange({ method: "ship", to: form, quote: res.quotes[0] ?? null });
    });
  };

  const shipping = value.method === "ship";
  const quoted = shipping && value.to && quotes;

  return (
    <div id="delivery" className="mt-7 scroll-mt-24">
      <h2 className="mb-3 text-base font-medium text-foreground">{canShip ? "Pickup or ship" : "How you get it"}</h2>
      <div className="grid gap-2">
        <button
          type="button"
          onClick={() => onChange({ method: "pickup" })}
          className={cn(
            "flex items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors",
            !shipping ? "border-gold bg-gold/10" : "border-border hover:border-foreground/40",
          )}
          aria-pressed={!shipping}
        >
          <Store className={cn("mt-0.5 size-5 shrink-0", !shipping ? "text-gold" : "text-muted-foreground")} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-foreground">Pick up in store</span>
              <span className="rounded-full bg-gold px-2 py-0.5 text-[11px] font-semibold text-black">
                Fastest
              </span>
              <span className="text-sm text-muted-foreground">Free</span>
            </span>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              {shop.pickupPromise} — no waiting on a carrier.
              {address ? ` ${address}.` : ` ${shop.city}, ${shop.state}.`}
            </span>
            <span className="mt-0.5 block text-xs text-muted-foreground">
              Bring a photo ID that matches the card you pay with.
            </span>
          </span>
        </button>

        {canShip && (
          <button
            type="button"
            onClick={() =>
              !shipping && onChange({ method: "ship", to: quotes ? form : null, quote: quotes?.[0] ?? null })
            }
            className={cn(
              "flex items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors",
              shipping ? "border-gold bg-gold/10" : "border-border hover:border-foreground/40",
            )}
            aria-pressed={shipping}
          >
            <Truck className={cn("mt-0.5 size-5 shrink-0", shipping ? "text-gold" : "text-muted-foreground")} />
            <span className="min-w-0 flex-1">
              <span className="font-medium text-foreground">Ship to me</span>
              <span className="mt-0.5 block text-sm text-muted-foreground">
                Live carrier rates by distance and speed.
                {price >= THREE_DS_THRESHOLD_USD && " Signature required on delivery."}
              </span>
            </span>
          </button>
        )}
      </div>

      {shipping && !quoted && (
        <form onSubmit={getRates} className="mt-3 grid gap-2 rounded-lg border border-border p-3">
          <input className={field} placeholder="Full name" autoComplete="shipping name" value={form.name} onChange={set("name")} required />
          <input className={field} placeholder="Street address" autoComplete="shipping address-line1" value={form.street1} onChange={set("street1")} required />
          <input className={field} placeholder="Apt, suite (optional)" autoComplete="shipping address-line2" value={form.street2} onChange={set("street2")} />
          <div className="grid grid-cols-[1fr_4.5rem_6.5rem] gap-2">
            <input className={field} placeholder="City" autoComplete="shipping address-level2" value={form.city} onChange={set("city")} required />
            <input className={field} placeholder="ST" autoComplete="shipping address-level1" value={form.state} onChange={set("state")} required maxLength={2} />
            <input className={field} placeholder="ZIP" autoComplete="shipping postal-code" inputMode="numeric" value={form.zip} onChange={set("zip")} required maxLength={10} />
          </div>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <button
            type="submit"
            disabled={isPending}
            className="rounded-md border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-60"
          >
            {isPending ? "Getting rates…" : "See shipping options"}
          </button>
        </form>
      )}

      {quoted && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <div className="mb-2 flex items-start justify-between gap-2 text-sm">
            <p className="text-muted-foreground">
              To {value.to!.name}, {value.to!.city}, {value.to!.state} {value.to!.zip}
            </p>
            <button
              type="button"
              onClick={() => {
                setQuotes(null);
                onChange({ method: "ship", to: null, quote: null });
              }}
              className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              <PenLine className="size-3" /> Change
            </button>
          </div>
          <div className="grid gap-1.5" role="radiogroup" aria-label="Shipping speed">
            {quotes!.map((q) => {
              const active = value.quote?.token === q.token;
              return (
                <button
                  key={q.token}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChange({ method: "ship", to: value.to, quote: q })}
                  className={cn(
                    "flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm",
                    active ? "border-gold bg-gold/10" : "border-border hover:border-foreground/40",
                  )}
                >
                  <span>
                    <span className="font-medium text-foreground">{SPEED_LABELS[q.speed]}</span>
                    <span className="text-muted-foreground">
                      {" "}· {q.carrier} {q.service}
                      {q.days ? ` · ~${q.days} business day${q.days === 1 ? "" : "s"}` : ""}
                    </span>
                  </span>
                  <span className="tnum font-medium text-foreground">{usd(q.amountUsd)}</span>
                </button>
              );
            })}
          </div>
          {testRates && (
            <p className="mt-2 text-xs text-amber-500">Test rates — live carrier rates aren&apos;t connected yet.</p>
          )}
        </div>
      )}
    </div>
  );
}
