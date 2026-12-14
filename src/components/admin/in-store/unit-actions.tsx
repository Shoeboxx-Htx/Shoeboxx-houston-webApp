"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  Banknote,
  Barcode,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Printer,
  QrCode,
  ScanLine,
  Smartphone,
  Tag,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { salesTax } from "@/lib/shop";
import { displayGtin } from "@/lib/scan/gtin";
import type { AdminUnitView } from "@/lib/queries/in-store";
import {
  addProductGtin,
  cancelInStoreCheckout,
  inStoreCheckoutStatus,
  recordInStoreSaleAction,
  releaseHoldAction,
  removeProductGtin,
  setUnitLocation,
  setUnitPrice,
  staffHoldAction,
  startInStoreCheckout,
} from "@/lib/actions/in-store";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";
const btn = "inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium disabled:opacity-50";

function usd(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", month: "short", day: "numeric" });
}

type Panel = "sell" | "hold" | "price" | "move" | "barcodes" | null;

export function UnitActions({
  view,
  taxRate,
  perms,
}: {
  view: AdminUnitView;
  taxRate: number;
  perms: { sell: boolean; inventory: boolean };
}) {
  const { unit, product, hold } = view;
  const forSale = unit.status === "available" || unit.status === "reserved";
  const [panel, setPanel] = useState<Panel>(forSale && perms.sell ? "sell" : null);

  const statusText =
    unit.status === "sold"
      ? `Sold ${unit.sale_channel === "in_store" ? "in store" : "online"}${unit.sold_at ? ` · ${new Date(unit.sold_at).toLocaleDateString()}` : ""}`
      : unit.status === "removed"
        ? "Removed"
        : hold
          ? `On hold until ${when(hold.expires_at)}`
          : unit.status === "reserved"
            ? "Someone is checking out online"
            : "For sale";

  return (
    <div className="space-y-4">
      <div className="flex gap-4">
        {unit.photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- Supabase storage URL, small thumbnail
          <img src={unit.photo} alt="" className="size-24 shrink-0 rounded-lg border border-border object-cover" />
        ) : (
          <div className="size-24 shrink-0 rounded-lg border border-border bg-secondary" />
        )}
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl uppercase leading-tight text-foreground">{product.title}</h1>
          <p className="text-sm text-foreground">
            Size <b>{unit.size}</b> · {unit.condition_grade} ·{" "}
            <span className="price font-semibold tabular-nums">{usd(unit.asking_price)}</span>
          </p>
          <p className={cn("text-xs", unit.status === "available" ? "text-emerald-600" : "text-muted-foreground")}>{statusText}</p>
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{unit.label_code}</span>
            {unit.location ? ` · ${unit.location}` : ""}
            {product.status !== "live" ? ` · not listed online (${product.status})` : ""}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {forSale && perms.sell && (
          <Tab active={panel === "sell"} onClick={() => setPanel("sell")} icon={Banknote} label="Sell" />
        )}
        {forSale && perms.sell && (
          <Tab active={panel === "hold"} onClick={() => setPanel("hold")} icon={Clock} label={hold ? "Hold" : "Hold"} />
        )}
        {forSale && perms.inventory && (
          <Tab active={panel === "price"} onClick={() => setPanel("price")} icon={Tag} label="Price" />
        )}
        {perms.inventory && <Tab active={panel === "move"} onClick={() => setPanel("move")} icon={MapPin} label="Move" />}
        {perms.inventory && (
          <Tab active={panel === "barcodes"} onClick={() => setPanel("barcodes")} icon={Barcode} label="Barcodes" />
        )}
        <Link href={`/admin/labels?units=${unit.id}`} className={cn(btn, "border border-border px-3 py-2 hover:bg-secondary")}>
          <Printer className="size-4" /> Label
        </Link>
        <Link href={`/admin/products/${product.id}`} className={cn(btn, "border border-border px-3 py-2 hover:bg-secondary")}>
          <ExternalLink className="size-4" /> Product
        </Link>
      </div>

      {panel === "sell" && forSale && perms.sell && <SellPanel view={view} taxRate={taxRate} />}
      {panel === "hold" && forSale && perms.sell && <HoldPanel view={view} />}
      {panel === "price" && forSale && perms.inventory && <PricePanel unitId={unit.id} price={unit.asking_price} />}
      {panel === "move" && perms.inventory && <MovePanel unitId={unit.id} location={unit.location} />}
      {panel === "barcodes" && perms.inventory && <BarcodePanel view={view} />}

      <Link href="/admin/scan" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ScanLine className="size-4" /> Scan another
      </Link>
    </div>
  );
}

function Tab({
  active,
  onClick,
  icon: Icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Banknote;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        btn,
        "px-3 py-2",
        active ? "bg-primary text-primary-foreground" : "border border-border hover:bg-secondary",
      )}
    >
      <Icon className="size-4" /> {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sell
// ---------------------------------------------------------------------------

type Method = "qr" | "tap" | "cash";

function SellPanel({ view, taxRate }: { view: AdminUnitView; taxRate: number }) {
  const router = useRouter();
  const { unit, hold } = view;
  const basePrice = hold ? hold.price_at_hold : unit.asking_price;
  const [method, setMethod] = useState<Method>("qr");
  const [price, setPrice] = useState(String(basePrice));
  const [addTax, setAddTax] = useState(true);
  const [contact, setContact] = useState("");
  const [reference, setReference] = useState("");
  const [cashGiven, setCashGiven] = useState("");
  const [heldOnline, setHeldOnline] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const p = Number(price) || 0;
  const tax = addTax ? salesTax(p, taxRate) : 0;
  const deposit = hold?.deposit ?? 0;
  const due = Math.max(p + tax - deposit, 0);
  const change = cashGiven ? Number(cashGiven) - due : null;

  if (done) {
    return (
      <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4">
        <p className="flex items-center gap-2 font-medium text-emerald-700">
          <CheckCircle2 className="size-5" /> Sold
        </p>
        <p className="text-sm text-foreground">{done}</p>
        <Link href="/admin/scan" className={cn(btn, "bg-primary text-primary-foreground")}>
          <ScanLine className="size-4" /> Scan the next pair
        </Link>
      </div>
    );
  }

  const record = (override = false) =>
    start(async () => {
      const res = await recordInStoreSaleAction({
        unitId: unit.id,
        method: method === "cash" ? "cash" : "tap",
        price: p,
        addTax,
        reference: reference || undefined,
        contact: contact || undefined,
        overrideOnlineHold: override,
      });
      if (res.ok) {
        setDone(res.message);
        router.refresh();
      } else {
        setHeldOnline(!!res.heldOnline);
        toast.error(res.message);
      }
    });

  return (
    <div className="space-y-4 rounded-xl border border-border p-4">
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: "qr", label: "Customer's phone", icon: Smartphone },
            { id: "tap", label: "Tap (Stripe app)", icon: QrCode },
            { id: "cash", label: "Cash", icon: Banknote },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMethod(m.id)}
            className={cn(
              "flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-xs font-medium",
              method === m.id ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground",
            )}
          >
            <m.icon className="size-5" />
            {m.label}
          </button>
        ))}
      </div>

      {hold && (
        <p className="rounded-md bg-secondary px-3 py-2 text-xs text-foreground">
          On hold for {hold.customer_name ?? hold.customer_email ?? "a customer"}
          {deposit > 0 ? ` · ${usd(deposit)} deposit paid (taken off the total)` : ""}.
        </p>
      )}

      <label className="block space-y-1">
        <span className="text-sm font-medium">Sale price (before tax)</span>
        <input className={cn(field, "tabular-nums")} type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
      </label>

      {method === "qr" ? (
        <QrCheckout unitId={unit.id} price={p} deposit={deposit} />
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={addTax} onChange={(e) => setAddTax(e.target.checked)} />
            Add sales tax ({(taxRate * 100).toFixed(2)}% = {usd(tax)})
          </label>
          <div className="rounded-md bg-secondary px-3 py-2 text-sm">
            Collect <b className="tabular-nums">{usd(due)}</b>
            {method === "tap" && (
              <span className="block text-xs text-muted-foreground">
                Charge it in the Stripe Dashboard app (Tap to Pay), then confirm here. The daily register
                check matches it to the Stripe charge.
              </span>
            )}
          </div>
          {method === "tap" && (
            <label className="block space-y-1">
              <span className="text-sm font-medium">Card last 4 or note (optional)</span>
              <input className={field} maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} />
            </label>
          )}
          {method === "cash" && (
            <label className="block space-y-1">
              <span className="text-sm font-medium">Cash given (optional)</span>
              <input className={cn(field, "tabular-nums")} type="number" inputMode="decimal" min={0} step="0.01" value={cashGiven} onChange={(e) => setCashGiven(e.target.value)} />
              {change != null && Number.isFinite(change) && (
                <span className={cn("block text-sm", change < 0 ? "text-red-600" : "text-foreground")}>
                  {change < 0 ? `Short ${usd(-change)}` : `Change: ${usd(change)}`}
                </span>
              )}
            </label>
          )}
          <label className="block space-y-1">
            <span className="text-sm font-medium">Customer phone or email (optional)</span>
            <input className={field} inputMode="email" placeholder="(713) 555-0100" value={contact} onChange={(e) => setContact(e.target.value)} />
            <span className="block text-xs text-muted-foreground">
              Sends their receipt and saves the pair to their profile (same profile as online orders). It
              doesn&rsquo;t sign them up for marketing.
            </span>
          </label>
          <button type="button" disabled={pending || p <= 0} onClick={() => record(false)} className={cn(btn, "w-full bg-primary text-primary-foreground")}>
            {pending ? "Saving…" : `Confirm ${method === "cash" ? "cash" : "tap"} sale · ${usd(due)}`}
          </button>
          {heldOnline && (
            <button type="button" disabled={pending} onClick={() => record(true)} className={cn(btn, "w-full border border-amber-500 text-amber-700")}>
              Sell anyway (the online buyer is refunded if they pay)
            </button>
          )}
        </>
      )}
    </div>
  );
}

function QrCheckout({ unitId, price, deposit }: { unitId: string; price: number; deposit: number }) {
  const router = useRouter();
  const [session, setSession] = useState<{ id: string; qr: string; url: string; amountDue: number } | null>(null);
  const [status, setStatus] = useState<"open" | "paid" | "expired">("open");
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!session || status !== "open") return;
    const t = setInterval(async () => {
      const res = await inStoreCheckoutStatus(session.id);
      if (res.ok && res.status !== "open") {
        setStatus(res.status);
        if (res.status === "paid") {
          if ("vibrate" in navigator) navigator.vibrate?.([60, 40, 60]);
          router.refresh();
        }
      }
    }, 3000);
    return () => clearInterval(t);
  }, [session, status, router]);

  if (!session) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          The customer scans a QR with their phone and pays with Apple Pay, Google Pay or a card. Tax is
          added at checkout when Stripe Tax is on. The pair is held while they pay.
        </p>
        <button
          type="button"
          disabled={pending || price <= 0}
          onClick={() =>
            start(async () => {
              const res = await startInStoreCheckout({ unitId, price });
              if (res.ok) {
                setSession({ id: res.sessionId, qr: res.qr, url: res.url, amountDue: res.amountDue });
                setStatus("open");
              } else toast.error(res.message);
            })
          }
          className={cn(btn, "w-full bg-primary text-primary-foreground")}
        >
          {pending ? "Starting…" : `Show payment QR · ${usd(Math.max(price - deposit, 0))}`}
        </button>
      </div>
    );
  }

  if (status === "paid") {
    return (
      <div className="space-y-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-center">
        <CheckCircle2 className="mx-auto size-10 text-emerald-600" />
        <p className="font-medium text-emerald-700">Paid — hand it over.</p>
        <p className="text-xs text-muted-foreground">Their receipt is emailed and the sale is on their profile.</p>
        <Link href="/admin/scan" className={cn(btn, "bg-primary text-primary-foreground")}>
          <ScanLine className="size-4" /> Scan the next pair
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-center">
      {status === "expired" ? (
        <p className="text-sm text-muted-foreground">This payment link expired. Start a new one.</p>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URL QR */}
          <img src={session.qr} alt="Payment QR code" className="mx-auto w-full max-w-xs rounded-lg bg-white p-2" />
          <p className="text-sm">
            Customer scans to pay <b className="tabular-nums">{usd(session.amountDue)}</b>
          </p>
          <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <span className="size-2 animate-pulse rounded-full bg-amber-500" /> Waiting for payment…
          </p>
        </>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            if (status === "open") {
              const res = await cancelInStoreCheckout(session.id);
              if (!res.ok) {
                toast.error(res.message ?? "Couldn't cancel.");
                return;
              }
              toast.success(res.message ?? "Canceled.");
            }
            setSession(null);
            router.refresh();
          })
        }
        className={cn(btn, "border border-border")}
      >
        <X className="size-4" /> {status === "open" ? "Cancel" : "Close"}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Hold
// ---------------------------------------------------------------------------

function HoldPanel({ view }: { view: AdminUnitView }) {
  const router = useRouter();
  const { unit, hold } = view;
  const [hours, setHours] = useState("24");
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  if (hold) {
    return (
      <div className="space-y-2 rounded-xl border border-border p-4 text-sm">
        <p>
          Held for <b>{hold.customer_name ?? hold.customer_email ?? hold.customer_phone ?? "a customer"}</b> until{" "}
          {when(hold.expires_at)}.
        </p>
        {hold.deposit > 0 && <p>Deposit paid: {usd(hold.deposit)} (taken off at the register).</p>}
        {hold.pickup_at && <p>Said they&rsquo;d come {when(hold.pickup_at)}.</p>}
        {hold.staff_note && <p className="text-muted-foreground">{hold.staff_note}</p>}
        <button
          type="button"
          disabled={pending}
          onClick={() => {
            if (!confirm("Release this hold and put the pair back on sale?" + (hold.deposit > 0 ? " The deposit is not refunded automatically." : ""))) return;
            start(async () => {
              const res = await releaseHoldAction(hold.id);
              if (res.ok) {
                toast.success(res.message ?? "Released.");
                router.refresh();
              } else toast.error(res.message ?? "Couldn't release.");
            });
          }}
          className={cn(btn, "border border-border")}
        >
          Release hold
        </button>
      </div>
    );
  }

  if (unit.status !== "available") {
    return <p className="rounded-xl border border-border p-4 text-sm text-muted-foreground">Someone is checking out online — it can be held once that ends.</p>;
  }

  return (
    <form
      className="space-y-3 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await staffHoldAction({ unitId: unit.id, hours: Number(hours), name, contact, note });
          if (res.ok) {
            toast.success(res.message ?? "On hold.");
            router.refresh();
          } else toast.error(res.message ?? "Couldn't hold it.");
        });
      }}
    >
      <p className="text-xs text-muted-foreground">Hold it for a customer in the store (no deposit). It&rsquo;s hidden from the site until the hold ends.</p>
      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1">
          <span className="text-sm font-medium">Hours</span>
          <input className={field} type="number" min={1} max={72} value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <label className="space-y-1">
          <span className="text-sm font-medium">Name</span>
          <input className={field} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Phone or email</span>
        <input className={field} maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} />
      </label>
      <label className="block space-y-1">
        <span className="text-sm font-medium">Note</span>
        <input className={field} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <button type="submit" disabled={pending} className={cn(btn, "w-full bg-primary text-primary-foreground")}>
        {pending ? "Holding…" : "Hold it"}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Price, move, barcodes
// ---------------------------------------------------------------------------

function PricePanel({ unitId, price }: { unitId: string; price: number }) {
  const router = useRouter();
  const [v, setV] = useState(String(price));
  const [pending, start] = useTransition();
  return (
    <form
      className="flex gap-2 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await setUnitPrice(unitId, Number(v));
          if (res.ok) {
            toast.success(res.message ?? "Saved.");
            router.refresh();
          } else toast.error(res.message ?? "Couldn't save.");
        });
      }}
    >
      <input className={cn(field, "tabular-nums")} type="number" inputMode="decimal" min={1} step="0.01" value={v} onChange={(e) => setV(e.target.value)} />
      <button type="submit" disabled={pending} className={cn(btn, "bg-primary text-primary-foreground")}>
        Save price
      </button>
    </form>
  );
}

function MovePanel({ unitId, location }: { unitId: string; location: string | null }) {
  const router = useRouter();
  const [v, setV] = useState(location ?? "");
  const [pending, start] = useTransition();
  return (
    <form
      className="flex gap-2 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await setUnitLocation(unitId, v);
          if (res.ok) {
            toast.success(res.message ?? "Saved.");
            router.refresh();
          } else toast.error(res.message ?? "Couldn't save.");
        });
      }}
    >
      <input className={field} maxLength={60} placeholder="Shelf / bin, e.g. Wall B3, Back room" value={v} onChange={(e) => setV(e.target.value)} />
      <button type="submit" disabled={pending} className={cn(btn, "bg-primary text-primary-foreground")}>
        Move
      </button>
    </form>
  );
}

function BarcodePanel({ view }: { view: AdminUnitView }) {
  const router = useRouter();
  const [gtin, setGtin] = useState("");
  const [size, setSize] = useState(view.unit.size);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <p className="text-xs text-muted-foreground">
        UPC/EAN numbers from the box labels of this product. Scanning a box with one of these finds the
        pairs. One per size is best (box barcodes are size-specific).
      </p>
      {view.gtins.length > 0 && (
        <ul className="divide-y divide-border text-sm">
          {view.gtins.map((g) => (
            <li key={g.gtin} className="flex items-center justify-between py-1.5">
              <span className="font-mono">{displayGtin(g.gtin)}</span>
              <span className="text-muted-foreground">{g.size ?? "any size"}</span>
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-red-600"
                onClick={() =>
                  start(async () => {
                    const res = await removeProductGtin(g.gtin);
                    if (res.ok) router.refresh();
                    else toast.error(res.message ?? "Couldn't remove.");
                  })
                }
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="grid grid-cols-[1fr_6rem_auto] gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const res = await addProductGtin({ productId: view.product.id, gtin, size: size || null });
            if (res.ok) {
              setGtin("");
              toast.success(res.message ?? "Linked.");
              router.refresh();
            } else toast.error(res.message ?? "Couldn't add.");
          });
        }}
      >
        <input className={field} inputMode="numeric" placeholder="UPC / EAN" value={gtin} onChange={(e) => setGtin(e.target.value)} />
        <input className={field} placeholder="Size" value={size} onChange={(e) => setSize(e.target.value)} />
        <button type="submit" disabled={pending || gtin.length < 8} className={cn(btn, "bg-primary px-3 text-primary-foreground")}>
          Add
        </button>
      </form>
    </div>
  );
}
