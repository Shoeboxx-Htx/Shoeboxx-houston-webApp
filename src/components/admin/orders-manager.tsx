"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { BadgeCheck, Clock, Copy, ExternalLink, Mail, Package, Phone, PackageCheck, Printer, RotateCcw, Store, Tag, Truck } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { FULFILLMENT_LABELS } from "@/lib/constants";
import {
  CARRIERS,
  CARRIER_LABELS,
  addressText,
  carrierLabel,
  formatPhone,
  parseShipping,
  trackingUrl,
  type Carrier,
} from "@/lib/shipping";
import {
  completePickup,
  markOrderPacked,
  markOrderShipped,
  markReadyForPickup,
  setOrderFulfillment,
} from "@/lib/actions/admin-orders";
import { buyShippingLabel, type LabelRate } from "@/lib/actions/shipping-labels";
import { releaseHoldAction } from "@/lib/actions/in-store";
import type { AdminHold, AdminOrder } from "@/lib/queries/admin";
import { resolveImageUrl } from "@/lib/images";
import { THREE_DS_THRESHOLD_USD } from "@/lib/constants";

export type QueueView = "new" | "packed" | "ready" | "holds" | "done" | "all";
type View = QueueView;

const field =
  "rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

function day(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

const isPaid = (o: AdminOrder) => o.payment_status === "paid";
const isPickup = (o: AdminOrder) => o.fulfillment_method === "pickup";
const isNew = (o: AdminOrder) => isPaid(o) && o.fulfillment_status === "unfulfilled" && o.fulfillment_method !== "in_store";
const isPacked = (o: AdminOrder) => isPaid(o) && o.fulfillment_status === "packed";
const isReady = (o: AdminOrder) => isPaid(o) && o.fulfillment_status === "ready_for_pickup";
const awaitingPickup = (o: AdminOrder) =>
  isPaid(o) &&
  isPickup(o) &&
  (o.fulfillment_status === "unfulfilled" || o.fulfillment_status === "packed" || o.fulfillment_status === "ready_for_pickup");
const isDone = (o: AdminOrder) =>
  o.fulfillment_status === "shipped" || o.fulfillment_status === "delivered" || o.fulfillment_status === "picked_up";

/**
 * The order queue: New -> Packed -> Ready (pickup) -> Picked up / Shipped,
 * plus pairs on hold. One list for pickup and shipped orders.
 */
export function OrdersManager({
  orders,
  holds = [],
  initialView = "new",
}: {
  orders: AdminOrder[];
  holds?: AdminHold[];
  initialView?: View;
}) {
  const [view, setView] = useState<View>(initialView);

  const counts = useMemo(
    () => ({
      new: orders.filter(isNew).length,
      packed: orders.filter(isPacked).length,
      ready: orders.filter(isReady).length,
      holds: holds.length,
      done: orders.filter(isDone).length,
      all: orders.length,
    }),
    [orders, holds],
  );

  const shown = orders.filter((o) =>
    view === "all"
      ? true
      : view === "new"
        ? isNew(o)
        : view === "packed"
          ? isPacked(o)
          : view === "ready"
            ? isReady(o)
            : view === "holds"
              ? false
              : isDone(o),
  );

  const views: { id: View; label: string }[] = [
    { id: "new", label: "New" },
    { id: "packed", label: "Packed" },
    { id: "ready", label: "Ready" },
    { id: "holds", label: "Holds" },
    { id: "done", label: "Done" },
    { id: "all", label: "All" },
  ];

  return (
    <div className="space-y-4">
      <div className="inline-flex max-w-full flex-wrap rounded-lg border border-border p-0.5">
        {views.map((v) => (
          <button
            key={v.id}
            onClick={() => setView(v.id)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
              view === v.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {v.label}
            <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{counts[v.id]}</span>
          </button>
        ))}
      </div>

      {view === "holds" ? (
        <HoldsList holds={holds} />
      ) : shown.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-20 text-center text-sm text-muted-foreground">
          {orders.length === 0
            ? "No orders yet."
            : view === "new"
              ? "No new orders — you're all caught up."
              : view === "packed"
                ? "Nothing packed and waiting."
                : view === "ready"
                  ? "No pickups waiting at the counter."
                  : "Nothing here."}
        </div>
      ) : (
        <ul className="space-y-3">
          {shown.map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </ul>
      )}
    </div>
  );
}

function OrderCard({ order: o }: { order: AdminOrder }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [carrier, setCarrier] = useState<Carrier>((o.carrier as Carrier) ?? "usps");
  const [tracking, setTracking] = useState(o.tracking_number ?? "");
  const [notify, setNotify] = useState(true);
  const [editing, setEditing] = useState(false);

  const addr = parseShipping(o.shipping);
  const name = o.customer_name ?? addr?.name ?? null;
  const track = trackingUrl(o.carrier, o.tracking_number);
  const refunded = o.payment_status?.includes("refunded");

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>, fallback?: string) =>
    startTransition(async () => {
      try {
        const res = await fn();
        if (res.ok) {
          toast.success(res.message ?? fallback ?? "Saved.");
          setEditing(false);
          router.refresh();
        } else toast.error(res.message ?? "Failed.");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed.");
      }
    });

  const ship = () =>
    run(() =>
      markOrderShipped({
        orderId: o.id,
        carrier,
        trackingNumber: tracking.trim() || undefined,
        notify,
      }),
    );

  const copyAddress = async () => {
    if (!addr) return;
    try {
      await navigator.clipboard.writeText(addressText({ ...addr, name }));
      toast.success("Address copied.");
    } catch {
      toast.error("Couldn't copy — select it manually.");
    }
  };

  const toShip = isPaid(o) && o.fulfillment_method === "ship" && (o.fulfillment_status === "unfulfilled" || o.fulfillment_status === "packed");
  const showForm = toShip || (isPaid(o) && !isPickup(o) && editing);

  return (
    <li className={cn("rounded-xl border border-border bg-card p-4", refunded && "opacity-70")}>
      {/* Header: item + amount + status */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {o.item ? (
            <Link href={`/product/${o.item.slug}`} target="_blank" className="font-medium text-foreground hover:underline">
              {o.item.brand} {o.item.model}
              {o.item.colorway && <span className="text-muted-foreground"> &ldquo;{o.item.colorway}&rdquo;</span>}
            </Link>
          ) : (
            <span className="font-medium text-muted-foreground">Item unavailable</span>
          )}
          <p className="text-sm text-muted-foreground">
            {o.item && <>Size {o.item.size} · </>}
            {day(o.created_at)} · #{o.id.slice(0, 8).toUpperCase()}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="font-semibold tabular-nums text-foreground">
            {o.amount != null ? usd(Number(o.amount)) : "—"}
          </span>
          <StatusChip order={o} />
        </div>
      </div>

      {refunded && (
        <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800">
          Refunded automatically — the pair sold to someone else first. Do not ship.
        </p>
      )}

      {o.evidence.dispute && <DisputeBanner order={o} />}

      {!isPickup(o) && o.address_changed && (
        <p className="mt-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-800">
          The buyer changed the address at payment after shipping was quoted — re-check the postage before buying the label.
        </p>
      )}

      {/* Ship to / Pickup */}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {isPickup(o) ? (
          <PickupBox order={o} />
        ) : (
        <div className="rounded-lg bg-secondary/50 px-3 py-2 text-sm">
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Ship to</span>
            {addr && addr.lines.length > 0 && (
              <button onClick={copyAddress} className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <Copy className="size-3" /> Copy
              </button>
            )}
          </div>
          {addr && addr.lines.length > 0 ? (
            <address className="not-italic leading-relaxed text-foreground">
              {name && <div className="font-medium">{name}</div>}
              {addr.lines.map((l) => (
                <div key={l}>{l}</div>
              ))}
            </address>
          ) : (
            <p className="text-muted-foreground">No address on file — check the payment in Stripe.</p>
          )}
          {o.shipping_service?.service && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              Paid for: {o.shipping_service.carrier} {o.shipping_service.service}
              {o.shipping_service.days ? ` · ~${o.shipping_service.days}d` : ""}
              {o.shipping_service.amount != null ? ` · ${usd(Number(o.shipping_service.amount))}` : ""}
              {o.shipping_service.signature && <b className="text-foreground"> · signature required</b>}
            </p>
          )}
        </div>
        )}
        <div className="rounded-lg bg-secondary/50 px-3 py-2 text-sm">
          <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">Customer</span>
          {o.customer_email ? (
            <a href={`mailto:${encodeURIComponent(o.customer_email)}`} className="flex items-center gap-1.5 break-all text-foreground hover:underline">
              <Mail className="size-3.5 shrink-0 text-muted-foreground" /> {o.customer_email}
            </a>
          ) : (
            <p className="text-muted-foreground">No email</p>
          )}
          {o.customer_phone && (
            <a href={`tel:${o.customer_phone.replace(/[^\d+]/g, "")}`} className="mt-1 flex items-center gap-1.5 text-foreground hover:underline">
              <Phone className="size-3.5 shrink-0 text-muted-foreground" /> {formatPhone(o.customer_phone)}
            </a>
          )}
        </div>
      </div>

      {/* Shipped info */}
      {o.fulfillment_method === "in_store" && (
        <p className="mt-3 text-sm text-muted-foreground">
          <Store className="mr-1.5 inline size-4" /> Paid by the customer&rsquo;s phone at the counter and handed over.
        </p>
      )}

      {/* Queue: New -> Packed, and the shipping label */}
      {isPaid(o) && o.fulfillment_method !== "in_store" && (o.fulfillment_status === "unfulfilled" || o.fulfillment_status === "packed") && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-border/60 pt-3">
          {o.fulfillment_status === "unfulfilled" ? (
            <button
              disabled={isPending}
              onClick={() => run(() => markOrderPacked(o.id, true))}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
            >
              <Package className="size-4" /> Packed
            </button>
          ) : (
            <button
              disabled={isPending}
              onClick={() => run(() => markOrderPacked(o.id, false))}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary disabled:opacity-60"
            >
              <RotateCcw className="size-4" /> Back to New
            </button>
          )}
          {o.fulfillment_method === "ship" && !o.label && <BuyLabel order={o} />}
          {o.label && (
            <a
              href={o.label.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              <Printer className="size-4" /> Print label
            </a>
          )}
          {o.label && (
            <span className="self-center text-xs text-muted-foreground">
              {o.label.carrier} {o.label.service}
              {o.label.cost != null ? ` · ${usd(Number(o.label.cost))}` : ""}
              {o.label.signature ? " · signature" : ""}
            </span>
          )}
        </div>
      )}

      {!isPickup(o) && o.fulfillment_method !== "in_store" && o.fulfillment_status !== "unfulfilled" && o.fulfillment_status !== "packed" && !editing && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
          <p className="text-sm text-foreground">
            <Truck className="mr-1.5 inline size-4 text-muted-foreground" />
            {carrierLabel(o.carrier) || "Shipped"}
            {o.tracking_number && (
              <>
                {" · "}
                {track ? (
                  <a href={track} target="_blank" rel="noopener noreferrer" className="font-mono hover:underline">
                    {o.tracking_number} <ExternalLink className="inline size-3" />
                  </a>
                ) : (
                  <span className="font-mono">{o.tracking_number}</span>
                )}
              </>
            )}
            {o.shipped_at && <span className="text-muted-foreground"> · shipped {day(o.shipped_at)}</span>}
            {o.delivered_at && <span className="text-muted-foreground"> · delivered {day(o.delivered_at)}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            {o.fulfillment_status === "shipped" && (
              <button
                disabled={isPending}
                onClick={() => run(() => setOrderFulfillment(o.id, "delivered"), "Marked delivered.")}
                className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
              >
                <PackageCheck className="size-4" /> Mark delivered
              </button>
            )}
            <button
              disabled={isPending}
              onClick={() => setEditing(true)}
              className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary disabled:opacity-60"
            >
              Edit tracking
            </button>
            <button
              disabled={isPending}
              onClick={() => {
                if (confirm("Move this order back to “To ship”? Carrier and tracking will be cleared.")) {
                  run(() => setOrderFulfillment(o.id, "unfulfilled"), "Moved back to To ship.");
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary disabled:opacity-60"
            >
              <RotateCcw className="size-4" /> Undo
            </button>
          </div>
        </div>
      )}

      {/* Ship form */}
      {showForm && (
        <div className="mt-3 border-t border-border/60 pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Carrier
              <select value={carrier} onChange={(e) => setCarrier(e.target.value as Carrier)} className={field}>
                {CARRIERS.map((c) => (
                  <option key={c} value={c}>
                    {CARRIER_LABELS[c]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex min-w-[12rem] flex-1 flex-col gap-1 text-xs text-muted-foreground">
              Tracking number (optional)
              <input
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="9400 1000 0000 0000 0000 00"
                className={cn(field, "font-mono")}
                inputMode="text"
                autoCapitalize="characters"
              />
            </label>
            <button
              disabled={isPending}
              onClick={ship}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              <Truck className="size-4" />
              {isPending ? "Saving…" : editing ? "Save" : "Mark shipped"}
            </button>
            {editing && (
              <button onClick={() => setEditing(false)} className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground">
                Cancel
              </button>
            )}
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} className="size-4" />
            Email the customer {editing ? "the updated tracking" : "that it shipped"}
          </label>
        </div>
      )}

      {awaitingPickup(o) && <PickupActions order={o} />}

      <EvidencePanel order={o} />
    </li>
  );
}

const OPEN_DISPUTE = new Set(["warning_needs_response", "needs_response", "warning_under_review", "under_review"]);

function DisputeBanner({ order: o }: { order: AdminOrder }) {
  const d = o.evidence.dispute!;
  const open = OPEN_DISPUTE.has(d.status);
  return (
    <div
      className={cn(
        "mt-3 rounded-lg px-3 py-2 text-sm",
        open ? "bg-red-600/10 text-red-800" : "bg-secondary text-foreground",
      )}
    >
      <span className="font-semibold">Dispute: {d.status.replace(/_/g, " ")}</span>
      {d.reason && <> · {d.reason.replace(/_/g, " ")}</>}
      {d.amount != null && <> · {usd(Number(d.amount))}</>}
      {open && d.dueBy && <> · respond by <b>{day(d.dueBy)}</b> in Stripe</>}
    </div>
  );
}

/** Everything Stripe asks for when fighting a dispute, in one place. */
function EvidencePanel({ order: o }: { order: AdminOrder }) {
  const e = o.evidence;
  const billing = parseShipping(e.billingAddress);
  const ship = parseShipping(o.shipping);
  const sameAddress =
    billing && ship && billing.lines.join("|").toLowerCase() === ship.lines.join("|").toLowerCase();
  const tds = e.threeDSecure?.result ?? null;
  const photos = e.itemSnapshot?.photos ?? [];
  const highValue = (o.amount ?? 0) >= THREE_DS_THRESHOLD_USD;

  const rows: [string, React.ReactNode][] = [
    [
      "3D Secure",
      tds === "authenticated" ? (
        <span className="text-green-700">Authenticated{e.threeDSecure?.version ? ` (v${e.threeDSecure.version})` : ""} — fraud liability on the bank</span>
      ) : tds ? (
        <span className={cn(highValue && "text-amber-700")}>{tds.replace(/_/g, " ")}</span>
      ) : (
        "—"
      ),
    ],
    [
      "Card",
      e.card?.last4
        ? `${e.card.brand ?? "card"} ••${e.card.last4}${e.card.wallet ? ` · ${e.card.wallet.replace(/_/g, " ")}` : ""}`
        : "—",
    ],
    ["Terms accepted", e.termsAcceptedAt ? new Date(e.termsAcceptedAt).toLocaleString() : "—"],
    [
      "Billing address",
      billing ? (
        <span>
          {billing.lines.join(", ")}
          {ship && !sameAddress && <span className="ml-1 text-amber-700">(differs from shipping)</span>}
        </span>
      ) : (
        "—"
      ),
    ],
    ["IP address", e.clientIp ?? "—"],
    ["Browser", e.userAgent ? <span className="break-all text-xs">{e.userAgent}</span> : "—"],
  ];
  if (e.taxAmount) rows.push(["Sales tax", usd(Number(e.taxAmount))]);
  if (o.fulfillment_method === "pickup") {
    rows.push([
      "Pickup ID check",
      e.pickupCheck ? (
        <span>
          ID name &ldquo;{e.pickupCheck.idName}&rdquo; matched the cardholder
          {e.pickupCheck.at ? ` · ${new Date(e.pickupCheck.at).toLocaleString()}` : ""}
          {e.pickupCheck.note ? ` · ${e.pickupCheck.note}` : ""}
        </span>
      ) : (
        "Not handed over yet"
      ),
    ]);
  }

  return (
    <details className="mt-3 border-t border-border/60 pt-3 text-sm">
      <summary className="cursor-pointer text-xs font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground">
        Dispute evidence
      </summary>
      <dl className="mt-2 grid gap-x-4 gap-y-1 sm:grid-cols-[10rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-foreground">{v}</dd>
          </div>
        ))}
      </dl>
      {e.itemSnapshot && (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground">
            Pair as sold: {e.itemSnapshot.condition_grade}
            {e.itemSnapshot.condition_notes ? ` — ${e.itemSnapshot.condition_notes}` : ""}
          </p>
          {photos.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {photos.map((p) => {
                const url = resolveImageUrl(p);
                return url ? (
                  <a key={p} href={url} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="size-16 rounded-md object-cover" />
                  </a>
                ) : null;
              })}
            </div>
          )}
        </div>
      )}
    </details>
  );
}

function StatusChip({ order: o }: { order: AdminOrder }) {
  if (o.payment_status !== "paid") {
    return (
      <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium capitalize text-amber-700">
        {(o.payment_status ?? "unknown").replace(/_/g, " ")}
      </span>
    );
  }
  const s = o.fulfillment_status;
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[11px] font-medium",
        s === "unfulfilled" && "bg-blue-600/15 text-blue-700",
        s === "packed" && "bg-sky-600/15 text-sky-700",
        s === "shipped" && "bg-violet-600/15 text-violet-700",
        s === "delivered" && "bg-green-600/15 text-green-700",
        s === "ready_for_pickup" && "bg-amber-500/15 text-amber-700",
        s === "picked_up" && "bg-green-600/15 text-green-700",
      )}
    >
      {o.fulfillment_method === "in_store"
        ? "Sold in store"
        : `${o.fulfillment_method === "pickup" ? "Pickup · " : ""}${FULFILLMENT_LABELS[s]}`}
    </span>
  );
}

function PickupBox({ order: o }: { order: AdminOrder }) {
  const billing = parseShipping(o.evidence.billingAddress);
  return (
    <div className="rounded-lg bg-secondary/50 px-3 py-2 text-sm">
      <span className="mb-1 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <Store className="size-3.5" /> In-store pickup
      </span>
      <p className="text-foreground">
        Cardholder: <b>{billing?.name ?? o.customer_name ?? "—"}</b>
      </p>
      <p className="text-xs text-muted-foreground">Their photo ID must match this name.</p>
      {o.ready_at && o.fulfillment_status === "ready_for_pickup" && (
        <p className="mt-1 text-xs text-muted-foreground">Ready since {day(o.ready_at)}</p>
      )}
      {o.picked_up_at && (
        <p className="mt-1 flex items-center gap-1 text-xs text-green-700">
          <BadgeCheck className="size-3.5" /> Picked up {day(o.picked_up_at)} · ID checked
        </p>
      )}
    </div>
  );
}

/** Ready → handed over, with the required photo-ID check. */
function PickupActions({ order: o }: { order: AdminOrder }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [handing, setHanding] = useState(false);
  const [idName, setIdName] = useState("");
  const [matches, setMatches] = useState(false);
  const [note, setNote] = useState("");
  const cardholder = parseShipping(o.evidence.billingAddress)?.name ?? o.customer_name ?? "the cardholder";

  const run = (fn: () => Promise<{ ok: boolean; message?: string }>) =>
    startTransition(async () => {
      const res = await fn();
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        setHanding(false);
        router.refresh();
      } else toast.error(res.message ?? "Failed.");
    });

  return (
    <div className="mt-3 border-t border-border/60 pt-3">
      {!handing ? (
        <div className="flex flex-wrap gap-2">
          {(o.fulfillment_status === "unfulfilled" || o.fulfillment_status === "packed") && (
            <button
              disabled={isPending}
              onClick={() => run(() => markReadyForPickup(o.id))}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              <PackageCheck className="size-4" /> {isPending ? "Saving…" : "Ready for pickup — email them"}
            </button>
          )}
          <button
            disabled={isPending}
            onClick={() => setHanding(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border px-4 py-2 text-sm hover:bg-secondary disabled:opacity-60"
          >
            <BadgeCheck className="size-4" /> Hand over
          </button>
        </div>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => completePickup({ orderId: o.id, idName, idMatches: matches, note: note || undefined }));
          }}
        >
          <p className="text-sm text-foreground">
            Check their photo ID. It must match <b>{cardholder}</b>.
          </p>
          <input
            value={idName}
            onChange={(e) => setIdName(e.target.value)}
            placeholder="Last name on the ID"
            className={field}
            required
            minLength={2}
          />
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input type="checkbox" checked={matches} onChange={(e) => setMatches(e.target.checked)} className="size-4" required />
            The photo ID matches the cardholder name
          </label>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" className={field} />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={isPending || !matches}
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
            >
              {isPending ? "Saving…" : "Confirm handover"}
            </button>
            <button type="button" onClick={() => setHanding(false)} className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:text-foreground">
              Cancel
            </button>
          </div>
          <p className="text-xs text-muted-foreground">
            ID doesn&apos;t match? Don&apos;t hand it over — stolen cards plus a pickup is a common sneaker fraud pattern. Contact the owner.
          </p>
        </form>
      )}
    </div>
  );
}

/** Buy the Shippo label for the service the customer paid for. */
function BuyLabel({ order: o }: { order: AdminOrder }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [rates, setRates] = useState<LabelRate[] | null>(null);

  const buy = (rateToken?: string, confirmAddressMismatch = false) =>
    startTransition(async () => {
      const res = await buyShippingLabel({ orderId: o.id, rateToken, confirmAddressMismatch });
      if (res.ok) {
        toast.success(res.message);
        window.open(res.labelUrl, "_blank", "noopener");
        setRates(null);
        router.refresh();
        return;
      }
      if (res.needsAddressConfirm) {
        if (confirm(`${res.message}\n\nBuy the label anyway?`)) buy(rateToken, true);
        return;
      }
      if (res.rates?.length) setRates(res.rates);
      toast.error(res.message);
    });

  return (
    <>
      <button
        disabled={isPending}
        onClick={() => buy()}
        className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
      >
        <Tag className="size-4" /> {isPending ? "Buying…" : "Buy label"}
      </button>
      {rates && (
        <select
          defaultValue=""
          disabled={isPending}
          onChange={(e) => e.target.value && buy(e.target.value)}
          className={field}
        >
          <option value="">Pick a service…</option>
          {rates.map((r) => (
            <option key={r.token} value={r.token}>
              {r.carrier} {r.service} · {usd(r.amount)}
              {r.days ? ` · ~${r.days}d` : ""}
            </option>
          ))}
        </select>
      )}
    </>
  );
}

/** Pairs on hold: paid deposits (from the site) and holds staff placed. */
function HoldsList({ holds }: { holds: AdminHold[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  if (holds.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border py-20 text-center text-sm text-muted-foreground">
        No pairs on hold.
      </div>
    );
  }
  const when = (iso: string) =>
    new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", month: "short", day: "numeric" });
  return (
    <ul className="space-y-3">
      {holds.map((h) => (
        <li key={h.id} className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium text-foreground">
                {h.item}
                {h.size && <span className="text-muted-foreground"> · {h.size}</span>}
              </p>
              <p className="text-sm text-muted-foreground">
                {h.customer ?? "Customer"}
                {h.customer_phone ? ` · ${formatPhone(h.customer_phone)}` : ""}
              </p>
            </div>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                h.paid ? "bg-amber-500/15 text-amber-700" : "bg-secondary text-foreground",
              )}
            >
              {h.paid ? `Deposit ${usd(h.deposit)}` : "Staff hold"}
            </span>
          </div>
          <p className="mt-2 flex items-center gap-1.5 text-sm text-foreground">
            <Clock className="size-4 text-muted-foreground" /> Held until {when(h.expires_at)}
            {h.pickup_at ? ` · coming ${when(h.pickup_at)}` : ""}
          </p>
          {h.staff_note && <p className="mt-1 text-sm text-muted-foreground">{h.staff_note}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {h.unit_id && (
              <Link
                href={`/admin/units/${h.unit_id}`}
                className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:opacity-90"
              >
                Sell · {usd(Math.max(h.price_at_hold - h.deposit, 0))} left
              </Link>
            )}
            <button
              disabled={isPending}
              onClick={() => {
                if (!confirm("Release this hold? The pair goes back on sale." + (h.paid ? " The deposit is not refunded automatically." : ""))) return;
                startTransition(async () => {
                  const res = await releaseHoldAction(h.id);
                  if (res.ok) {
                    toast.success(res.message ?? "Released.");
                    router.refresh();
                  } else toast.error(res.message ?? "Failed.");
                });
              }}
              className="rounded-md border border-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary disabled:opacity-60"
            >
              Release
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
