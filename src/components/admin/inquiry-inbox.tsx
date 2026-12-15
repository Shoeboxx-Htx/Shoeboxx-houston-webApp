"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Check, Mail, MessageSquare, Phone, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useShop } from "@/components/shop-provider";
import { INQUIRY_TYPE_LABELS } from "@/lib/constants";
import { setInquiryHandled, deleteInquiry } from "@/lib/actions/admin-inquiries";
import type { AdminInquiry } from "@/lib/queries/admin";

type View = "open" | "handled" | "all";
type TypeFilter = "all" | AdminInquiry["type"];

const VIEWS: { id: View; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "handled", label: "Handled" },
  { id: "all", label: "All" },
];

const TYPES: { id: TypeFilter; label: string }[] = [
  { id: "all", label: "All types" },
  { id: "sell", label: "Sell" },
  { id: "trade", label: "Trade" },
  { id: "contact", label: "Messages" },
];

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function replyHref(i: AdminInquiry, shopName: string) {
  const subject =
    i.type === "contact"
      ? `Re: your message to ${shopName}`
      : `Re: your ${i.type} offer${i.item ? ` — ${i.item}` : ""}`;
  return `mailto:${encodeURIComponent(i.email)}?subject=${encodeURIComponent(subject)}`;
}

/** Digits (and a leading +) only, so tel:/sms: links are well-formed. */
function phoneDigits(p: string) {
  return p.replace(/[^\d+]/g, "");
}

export function InquiryInbox({ inquiries }: { inquiries: AdminInquiry[] }) {
  const shop = useShop();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [view, setView] = useState<View>("open");
  const [type, setType] = useState<TypeFilter>("all");

  const counts = useMemo(
    () => ({
      open: inquiries.filter((i) => !i.handled).length,
      handled: inquiries.filter((i) => i.handled).length,
      all: inquiries.length,
    }),
    [inquiries],
  );

  const shown = inquiries.filter(
    (i) =>
      (view === "all" || (view === "open" ? !i.handled : i.handled)) &&
      (type === "all" || i.type === type),
  );

  const act = (fn: () => Promise<{ ok: boolean; message?: string }>, done?: string) =>
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          if (done) toast.success(done);
          router.refresh();
        } else toast.error(res.message ?? "Failed.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed.");
      }
    });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border p-0.5">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              onClick={() => setView(v.id)}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                view === v.id
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v.label}
              <span className="ml-1.5 tabular-nums text-xs text-muted-foreground">
                {counts[v.id]}
              </span>
            </button>
          ))}
        </div>
        <select
          value={type}
          onChange={(e) => setType(e.target.value as TypeFilter)}
          className="rounded-md border border-input bg-background px-3 py-1.5 text-sm"
          aria-label="Filter by type"
        >
          {TYPES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-20 text-center text-sm text-muted-foreground">
          {view === "open" ? "All caught up — nothing waiting." : "Nothing here."}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((i) => (
            <li
              key={i.id}
              className={cn(
                "rounded-xl border border-border bg-card p-4",
                i.handled && "opacity-70",
              )}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-medium",
                        i.type === "contact"
                          ? "bg-muted text-muted-foreground"
                          : "bg-amber-500/15 text-amber-700",
                      )}
                    >
                      {INQUIRY_TYPE_LABELS[i.type]}
                    </span>
                    {i.handled && (
                      <span className="rounded-full bg-green-600/15 px-2 py-0.5 text-[11px] font-medium text-green-700">
                        Handled
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 font-medium text-foreground">{i.name}</p>
                  <p className="break-all text-sm text-muted-foreground">
                    {i.email}
                    {i.phone && <> · {i.phone}</>}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">{when(i.created_at)}</span>
              </div>

              {(i.item || i.asking_price != null) && (
                <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-secondary/50 px-3 py-2">
                  <span className="text-sm text-foreground">{i.item ?? "—"}</span>
                  {i.asking_price != null && (
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      Asking {usd(Number(i.asking_price))}
                    </span>
                  )}
                </div>
              )}

              {i.photos.length > 0 && (
                <ul className="mt-3 flex flex-wrap gap-2">
                  {i.photos.map((p, n) => (
                    <li key={p.path}>
                      {p.url ? (
                        <a
                          href={p.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open full size"
                          className="block size-20 overflow-hidden rounded-lg border border-border bg-muted hover:opacity-90 sm:size-24"
                        >
                          {/* Signed URL from a private bucket; expires in an hour. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.url}
                            alt={`Photo ${n + 1} from ${i.name}`}
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        </a>
                      ) : (
                        <span className="flex size-20 items-center justify-center rounded-lg border border-dashed border-border text-[10px] text-muted-foreground sm:size-24">
                          Unavailable
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {i.message && (
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                  {i.message}
                </p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <a
                  href={replyHref(i, shop.shortName)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
                >
                  <Mail className="size-4" /> Reply
                </a>
                {i.type !== "contact" && (
                  <a
                    href="/admin/trade-ins"
                    className="inline-flex items-center gap-1.5 rounded-md border border-gold/40 px-3 py-1.5 text-sm text-foreground hover:bg-secondary"
                  >
                    Make an offer →
                  </a>
                )}
                {i.phone && (
                  <>
                    <a
                      href={`tel:${phoneDigits(i.phone)}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                    >
                      <Phone className="size-4" /> Call
                    </a>
                    <a
                      href={`sms:${phoneDigits(i.phone)}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary"
                    >
                      <MessageSquare className="size-4" /> Text
                    </a>
                  </>
                )}
                <button
                  disabled={isPending}
                  onClick={() =>
                    act(
                      () => setInquiryHandled(i.id, !i.handled),
                      i.handled ? "Moved back to open." : "Marked handled.",
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
                >
                  {i.handled ? (
                    <>
                      <RotateCcw className="size-4" /> Reopen
                    </>
                  ) : (
                    <>
                      <Check className="size-4" /> Mark handled
                    </>
                  )}
                </button>
                <button
                  disabled={isPending}
                  onClick={() => {
                    if (confirm(`Delete this ${INQUIRY_TYPE_LABELS[i.type].toLowerCase()} from ${i.name}? This can't be undone.`)) {
                      act(() => deleteInquiry(i.id), "Deleted.");
                    }
                  }}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-red-500 hover:bg-secondary disabled:opacity-60"
                  aria-label="Delete"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
