"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Mail, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  cancelTradeInAction,
  completeTradeInAction,
  saveTradeInDetailsAction,
  sendTradeOfferAction,
} from "@/lib/actions/admin-trade-ins";
import { CONDITION_GRADES, TRADE_IN_CREDIT_BONUS, TRADE_IN_STATUS_LABELS } from "@/lib/constants";
import type { AdminTradeIn } from "@/lib/queries/trade-ins";

const field = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";

function usd(n: number | null | undefined) {
  return n == null ? "—" : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

/** One trade-in on the admin board: details, offer, answer, drop-off. */
export function TradeInCard({
  t,
  suggestSlot,
}: {
  t: AdminTradeIn;
  /** Offer calculator (pricing tools), when available. */
  suggestSlot?: (apply: (cash: number) => void) => React.ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [details, setDetails] = useState({
    brand: t.brand ?? "",
    model: t.model ?? "",
    styleCode: t.style_code ?? "",
    size: t.size ?? "",
    condition: t.condition_grade ?? "",
    internalNote: t.internal_note ?? "",
  });
  const [cash, setCash] = useState(t.cash_offer != null ? String(t.cash_offer) : "");
  const [credit, setCredit] = useState(t.credit_offer != null ? String(t.credit_offer) : "");
  const [note, setNote] = useState(t.note ?? "");
  const [link, setLink] = useState<string | null>(null);

  const editable = t.status === "draft" || t.status === "offered";
  const setCashAndCredit = (v: string) => {
    setCash(v);
    const n = Number(v);
    if (v && Number.isFinite(n)) setCredit(String(Math.round(n * (1 + TRADE_IN_CREDIT_BONUS))));
  };

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, done?: string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) {
        toast.error(res.message ?? "Failed.");
        return;
      }
      if (done) toast.success(done);
      router.refresh();
    });

  const sendOffer = () =>
    start(async () => {
      const res = await sendTradeOfferAction({
        id: t.id,
        cash: cash || undefined,
        credit: credit || undefined,
        note: note || undefined,
      });
      if (!res.ok) {
        toast.error(res.message ?? "Couldn't send.");
        return;
      }
      setLink(res.link ?? null);
      toast.success(res.emailed ? "Offer emailed." : "Offer saved — no email on file, share the link.");
      router.refresh();
    });

  return (
    <li id={t.id} className="scroll-mt-24 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-medium",
              t.status === "accepted" ? "bg-green-600/15 text-green-700" : "bg-amber-500/15 text-amber-700",
            )}
          >
            {TRADE_IN_STATUS_LABELS[t.status]}
            {t.status === "accepted" && t.choice && ` · ${t.choice === "credit" ? `credit ${usd(t.credit_offer)}` : `cash ${usd(t.cash_offer)}`}`}
          </span>
          <p className="mt-1.5 font-medium text-foreground">{t.contact.name ?? "Walk-in"}</p>
          <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
            {t.contact.email && (
              <a href={`mailto:${t.contact.email}`} className="inline-flex items-center gap-1 hover:underline">
                <Mail className="size-3" /> {t.contact.email}
              </a>
            )}
            {t.contact.phone && (
              <a href={`tel:${t.contact.phone}`} className="inline-flex items-center gap-1 hover:underline">
                <Phone className="size-3" /> {t.contact.phone}
              </a>
            )}
          </p>
        </div>
        <span className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleDateString()}</span>
      </div>

      {(t.item_text || t.askingPrice != null) && (
        <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2 text-sm">
          <span className="text-foreground">{t.item_text ?? "—"}</span>
          {t.askingPrice != null && <span className="font-semibold tabular-nums">Asking {usd(t.askingPrice)}</span>}
        </div>
      )}
      {t.message && <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">{t.message}</p>}
      {t.photos.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {t.photos.map((p, n) =>
            p.url ? (
              <li key={p.path}>
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="block size-20 overflow-hidden rounded-lg border border-border">
                  {/* Signed URL from a private bucket. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt={`Photo ${n + 1}`} className="size-full object-cover" loading="lazy" />
                </a>
              </li>
            ) : null,
          )}
        </ul>
      )}

      {/* Structured details */}
      <div className="mt-4 grid gap-2 sm:grid-cols-6">
        <input className={cn(field, "sm:col-span-2")} placeholder="Brand" value={details.brand} onChange={(e) => setDetails({ ...details, brand: e.target.value })} disabled={!editable} />
        <input className={cn(field, "sm:col-span-2")} placeholder="Model / colorway" value={details.model} onChange={(e) => setDetails({ ...details, model: e.target.value })} disabled={!editable} />
        <input className={field} placeholder="Style code" value={details.styleCode} onChange={(e) => setDetails({ ...details, styleCode: e.target.value })} disabled={!editable} />
        <input className={field} placeholder="Size" value={details.size} onChange={(e) => setDetails({ ...details, size: e.target.value })} disabled={!editable} />
        <select className={cn(field, "sm:col-span-2")} value={details.condition} onChange={(e) => setDetails({ ...details, condition: e.target.value })} disabled={!editable}>
          <option value="">Condition…</option>
          {CONDITION_GRADES.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <input className={cn(field, "sm:col-span-3")} placeholder="Staff note (private)" value={details.internalNote} onChange={(e) => setDetails({ ...details, internalNote: e.target.value })} />
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => saveTradeInDetailsAction({ id: t.id, ...details }), "Saved.")}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
        >
          Save details
        </button>
      </div>

      {/* Offer */}
      {editable && (
        <div className="mt-4 rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-muted-foreground">
              Cash
              <input className={cn(field, "mt-1 w-28 tabular-nums")} inputMode="decimal" placeholder="$" value={cash} onChange={(e) => setCashAndCredit(e.target.value.replace(/[^0-9.]/g, ""))} />
            </label>
            <label className="text-xs text-muted-foreground">
              Store credit (+{Math.round(TRADE_IN_CREDIT_BONUS * 100)}%)
              <input className={cn(field, "mt-1 w-28 tabular-nums")} inputMode="decimal" placeholder="$" value={credit} onChange={(e) => setCredit(e.target.value.replace(/[^0-9.]/g, ""))} />
            </label>
            {suggestSlot?.((n) => setCashAndCredit(String(n)))}
          </div>
          <textarea className={cn(field, "mt-2")} rows={2} placeholder="Note to the customer (optional)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} />
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={sendOffer}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
            >
              {t.status === "offered" ? "Update & resend offer" : "Send offer"}
            </button>
            {t.status === "offered" && t.expires_at && (
              <span className="self-center text-xs text-muted-foreground">
                Sent {t.offered_at ? new Date(t.offered_at).toLocaleDateString() : ""} · open until {new Date(t.expires_at).toLocaleDateString()}
              </span>
            )}
          </div>
          {link && (
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(link).then(() => toast.success("Link copied."))}
              className="mt-2 inline-flex items-center gap-1 break-all text-left text-xs text-muted-foreground hover:text-foreground"
            >
              <Copy className="size-3 shrink-0" /> {link}
            </button>
          )}
        </div>
      )}

      {/* Drop-off */}
      <div className="mt-3 flex flex-wrap gap-2">
        {t.status === "accepted" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => completeTradeInAction({ id: t.id }), t.choice === "credit" ? "Credit added." : "Marked paid.")}
            className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            Received — {t.choice === "credit" ? `add ${usd(t.credit_offer)} credit` : `paid ${usd(t.cash_offer)} cash`}
          </button>
        )}
        {(t.status === "offered" || t.status === "draft") && (t.credit_offer != null || t.cash_offer != null) && (
          <>
            {t.credit_offer != null && t.customer_id && (
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => completeTradeInAction({ id: t.id, choice: "credit" }), "Credit added.")}
                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
              >
                At the counter: took credit
              </button>
            )}
            {t.cash_offer != null && (
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => completeTradeInAction({ id: t.id, choice: "cash" }), "Marked paid.")}
                className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
              >
                At the counter: took cash
              </button>
            )}
          </>
        )}
        {t.status !== "completed" && t.status !== "canceled" && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (confirm("Cancel this trade-in? Any pending credit is removed.")) run(() => cancelTradeInAction(t.id), "Canceled.");
            }}
            className="ml-auto rounded-md border border-border px-3 py-1.5 text-sm text-red-500 hover:bg-secondary disabled:opacity-60"
          >
            Cancel
          </button>
        )}
      </div>
    </li>
  );
}
