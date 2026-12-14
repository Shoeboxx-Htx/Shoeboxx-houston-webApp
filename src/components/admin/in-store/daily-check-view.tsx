"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChargeMatch, RegisterDay } from "@/lib/daily-check";
import { linkTapSale, saveCloseout, voidSale } from "@/lib/actions/daily-check";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}
function time(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}
function shift(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const METHOD: Record<string, string> = { cash: "Cash", tap: "Tap", qr_checkout: "Phone QR" };
const MATCH: Record<ChargeMatch, string> = {
  online_order: "Online order",
  in_store_qr: "In store · phone QR",
  hold_deposit: "Hold deposit",
  preorder: "Pre-order",
  tap_sale: "In store · tap (logged)",
  unmatched: "Not logged",
};

export function RegisterDayView({ day, today }: { day: RegisterDay; today: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [opening, setOpening] = useState(String(day.closeout?.opening_float ?? 0));
  const [counted, setCounted] = useState(day.closeout?.counted_cash != null ? String(day.closeout.counted_cash) : "");
  const [notes, setNotes] = useState(day.closeout?.notes ?? "");

  const expected = (Number(opening) || 0) + day.totals.cash;
  const variance = counted === "" ? null : Number(counted) - expected;
  const unmatched = (day.charges ?? []).filter((c) => c.match === "unmatched");
  const tapSalesUnlinked = day.sales.filter(
    (s) => !s.voided && s.method === "tap" && !(day.charges ?? []).some((c) => c.saleId === s.id),
  );

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        router.refresh();
      } else toast.error(res.message ?? "Failed.");
    });

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link href={`/admin/daily-check?date=${shift(day.date, -1)}`} className="rounded-md border border-border p-2 hover:bg-secondary" aria-label="Previous day">
          <ChevronLeft className="size-4" />
        </Link>
        <input
          type="date"
          value={day.date}
          max={today}
          onChange={(e) => e.target.value && router.push(`/admin/daily-check?date=${e.target.value}`)}
          className="rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
        {day.date < today && (
          <Link href={`/admin/daily-check?date=${shift(day.date, 1)}`} className="rounded-md border border-border p-2 hover:bg-secondary" aria-label="Next day">
            <ChevronRight className="size-4" />
          </Link>
        )}
        {day.closeout?.closed_at && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-emerald-700">
            <CheckCircle2 className="size-4" /> Closed out {new Date(day.closeout.closed_at).toLocaleString()}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Cash" value={usd(day.totals.cash)} />
        <Stat label="Tap" value={usd(day.totals.tap)} />
        <Stat label="Phone QR" value={usd(day.totals.qr)} />
        <Stat label="Sales tax collected" value={usd(day.totals.tax)} />
      </div>

      {(unmatched.length > 0 || tapSalesUnlinked.length > 0) && (
        <div className="space-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="flex items-center gap-2 font-medium text-amber-800">
            <AlertTriangle className="size-4" /> Needs a look
          </p>
          {unmatched.length > 0 && (
            <p>
              {unmatched.length} Stripe charge{unmatched.length === 1 ? "" : "s"} today {unmatched.length === 1 ? "isn't" : "aren't"} tied to any sale. If it was a tap sale, log it from the pair&rsquo;s screen (scan it), then link it below.
            </p>
          )}
          {tapSalesUnlinked.length > 0 && (
            <p>
              {tapSalesUnlinked.length} tap sale{tapSalesUnlinked.length === 1 ? " has" : "s have"} no matching Stripe charge yet. Link {tapSalesUnlinked.length === 1 ? "it" : "them"} to the charge below.
            </p>
          )}
        </div>
      )}

      <section className="space-y-2">
        <h2 className="font-display text-sm uppercase tracking-widest">Sales logged ({day.totals.count})</h2>
        {day.sales.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">No in-store sales on this day.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {day.sales.map((s) => (
              <li key={s.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm", s.voided && "opacity-50")}>
                <span className="w-16 text-xs text-muted-foreground">{time(s.created_at)}</span>
                <span className="min-w-0 flex-1 truncate">
                  {s.unitId ? (
                    <Link href={`/admin/units/${s.unitId}`} className="hover:underline">
                      {s.item}
                    </Link>
                  ) : (
                    s.item
                  )}
                  {s.reference ? <span className="text-muted-foreground"> · {s.reference}</span> : null}
                  {s.voided ? <span className="text-red-600"> · voided ({s.void_reason})</span> : null}
                </span>
                <span className="rounded bg-secondary px-1.5 py-0.5 text-xs">{METHOD[s.method]}</span>
                <span className="w-20 text-right tabular-nums">{usd(s.total)}</span>
                {!s.voided && s.method !== "qr_checkout" && (
                  <button
                    type="button"
                    disabled={pending}
                    className="text-xs text-muted-foreground hover:text-red-600"
                    onClick={() => {
                      const reason = prompt("Why void this sale? The pair goes back on sale.");
                      if (reason) run(() => voidSale(s.id, reason));
                    }}
                  >
                    Void
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="font-display text-sm uppercase tracking-widest">Stripe charges</h2>
        {day.stripeError ? (
          <p className="text-sm text-red-600">{day.stripeError}</p>
        ) : (day.charges ?? []).length === 0 ? (
          <p className="rounded-xl border border-dashed border-border py-8 text-center text-sm text-muted-foreground">No Stripe charges on this day.</p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border">
            {(day.charges ?? []).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                <span className="w-16 text-xs text-muted-foreground">{time(c.created)}</span>
                <span className="min-w-0 flex-1 truncate">
                  {c.brand ? `${c.brand.toUpperCase()} ` : ""}
                  {c.last4 ? `•${c.last4}` : ""}
                  {c.wallet ? ` · ${c.wallet.replace("_", " ")}` : ""}
                  {c.refunded > 0 ? <span className="text-muted-foreground"> · refunded {usd(c.refunded)}</span> : null}
                </span>
                <span
                  className={cn(
                    "rounded px-1.5 py-0.5 text-xs",
                    c.match === "unmatched" ? "bg-amber-500/20 text-amber-800" : "bg-secondary",
                  )}
                >
                  {MATCH[c.match]}
                </span>
                <span className="w-20 text-right tabular-nums">{usd(c.amount)}</span>
                {c.match === "unmatched" && c.paymentIntent && tapSalesUnlinked.length > 0 && (
                  <select
                    defaultValue=""
                    disabled={pending}
                    onChange={(e) => e.target.value && run(() => linkTapSale(e.target.value, c.paymentIntent!))}
                    className="rounded-md border border-input bg-background px-2 py-1 text-xs"
                  >
                    <option value="">Link to tap sale…</option>
                    {tapSalesUnlinked
                      .slice()
                      .sort((a, b) => Math.abs(a.total - c.amount) - Math.abs(b.total - c.amount))
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {usd(s.total)} · {s.item}
                        </option>
                      ))}
                  </select>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-xl border border-border p-4">
        <h2 className="font-display text-sm uppercase tracking-widest">Close out the drawer</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-sm font-medium">Opening cash</span>
            <input type="number" min={0} step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm tabular-nums" />
          </label>
          <div className="space-y-1">
            <span className="text-sm font-medium">Expected in drawer</span>
            <p className="rounded-md bg-secondary px-3 py-2 text-sm tabular-nums">{usd(expected)}</p>
          </div>
          <label className="space-y-1">
            <span className="text-sm font-medium">Counted</span>
            <input type="number" min={0} step="0.01" value={counted} onChange={(e) => setCounted(e.target.value)} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm tabular-nums" />
          </label>
        </div>
        {variance != null && Number.isFinite(variance) && (
          <p className={cn("text-sm font-medium", Math.abs(variance) < 0.005 ? "text-emerald-700" : "text-red-600")}>
            {Math.abs(variance) < 0.005 ? "Balances." : `${variance > 0 ? "Over" : "Short"} by ${usd(Math.abs(variance))}`}
          </p>
        )}
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={2000}
          placeholder="Notes (optional)"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          rows={2}
        />
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            run(() =>
              saveCloseout({
                date: day.date,
                openingFloat: Number(opening) || 0,
                countedCash: counted === "" ? null : Number(counted),
                notes,
              }),
            )
          }
          className="rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {day.closeout?.closed_at ? "Update close-out" : "Save close-out"}
        </button>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}
