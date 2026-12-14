"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CodeScanner } from "@/components/admin/scan/code-scanner";
import { addProductGtin, resolveScanAction, type ScanUnitSummary } from "@/lib/actions/in-store";
import { displayGtin } from "@/lib/scan/gtin";

type Found =
  | { type: "units"; productId: string; title: string; size: string | null; gtin: string; units: ScanUnitSummary[] }
  | { type: "unknown_gtin"; gtin: string }
  | { type: "none"; code: string; reason?: string };

export function ScanWorkspace({
  products,
  canLink,
}: {
  products: { id: string; title: string }[];
  canLink: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [found, setFound] = useState<Found | null>(null);

  const onCode = (code: string) =>
    start(async () => {
      const res = await resolveScanAction(code);
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      const r = res.resolution;
      switch (r.kind) {
        case "unit":
          router.push(`/admin/units/${r.unitId}`);
          return;
        case "pickup":
          router.push(`/admin/handover/${r.orderId}`);
          return;
        case "gtin": {
          const units = res.units ?? [];
          if (units.length === 1) {
            router.push(`/admin/units/${units[0].id}`);
            return;
          }
          setFound({
            type: "units",
            productId: r.productId,
            title: res.product?.title ?? "Product",
            size: r.size,
            gtin: r.gtin,
            units,
          });
          return;
        }
        case "unknown_gtin":
          setFound({ type: "unknown_gtin", gtin: r.gtin });
          return;
        default:
          setFound({ type: "none", code: r.code, reason: r.reason });
      }
    });

  return (
    <div className="space-y-4">
      <CodeScanner onCode={onCode} busy={pending} />

      {found?.type === "units" && (
        <div className="rounded-xl border border-border p-4">
          <p className="text-sm font-medium text-foreground">{found.title}</p>
          <p className="text-xs text-muted-foreground">
            Barcode {displayGtin(found.gtin)}
            {found.size ? ` · size ${found.size}` : ""}
          </p>
          {found.units.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">
              No pairs of this {found.size ? "size " : ""}in stock.{" "}
              <Link href={`/admin/products/${found.productId}`} className="text-foreground underline">
                Open the product
              </Link>{" "}
              to add one.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {found.units.map((u) => (
                <li key={u.id}>
                  <Link href={`/admin/units/${u.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:bg-secondary/50">
                    <span>
                      <span className="font-medium">{u.size}</span> · {u.condition_grade}
                      {u.location ? <span className="text-muted-foreground"> · {u.location}</span> : null}
                      {u.status === "reserved" ? <span className="text-amber-600"> · on hold</span> : null}
                    </span>
                    <span className="tabular-nums">${u.asking_price.toLocaleString()}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {found?.type === "unknown_gtin" && (
        <LinkBarcode gtin={found.gtin} products={products} canLink={canLink} onDone={() => setFound(null)} />
      )}

      {found?.type === "none" && (
        <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          {found.reason ?? (
            <>
              Nothing matches <span className="font-mono text-foreground">{found.code.slice(0, 60)}</span>.
            </>
          )}
        </div>
      )}
    </div>
  );
}

function LinkBarcode({
  gtin,
  products,
  canLink,
  onDone,
}: {
  gtin: string;
  products: { id: string; title: string }[];
  canLink: boolean;
  onDone: () => void;
}) {
  const [q, setQ] = useState("");
  const [productId, setProductId] = useState("");
  const [size, setSize] = useState("");
  const [pending, start] = useTransition();
  const shown = q.trim()
    ? products.filter((p) => p.title.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 30)
    : [];

  if (!canLink) {
    return (
      <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
        Barcode {displayGtin(gtin)} isn&rsquo;t linked to a product yet. Ask someone who manages inventory to link it.
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border p-4">
      <div>
        <p className="text-sm font-medium text-foreground">New barcode: {displayGtin(gtin)}</p>
        <p className="text-xs text-muted-foreground">
          Link it to a product once; every box with this barcode will find it after that. The size makes
          it exact (box labels carry the size).
        </p>
      </div>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search products…"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      {shown.length > 0 && (
        <ul className="max-h-56 overflow-auto rounded-md border border-border">
          {shown.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                onClick={() => {
                  setProductId(p.id);
                  setQ(p.title);
                }}
                className={`w-full px-3 py-2 text-left text-sm hover:bg-secondary ${productId === p.id ? "bg-secondary" : ""}`}
              >
                {p.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      <input
        value={size}
        onChange={(e) => setSize(e.target.value)}
        placeholder="Size on the box (e.g. M 10) — optional"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      <button
        type="button"
        disabled={!productId || pending}
        onClick={() =>
          start(async () => {
            const res = await addProductGtin({ productId, gtin, size: size.trim() || null });
            if (res.ok) {
              toast.success(res.message ?? "Linked.");
              onDone();
            } else toast.error(res.message ?? "Couldn't link it.");
          })
        }
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        Link barcode
      </button>
    </div>
  );
}
