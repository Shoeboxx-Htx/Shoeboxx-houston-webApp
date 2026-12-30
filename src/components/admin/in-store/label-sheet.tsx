"use client";

import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { pairName } from "@/lib/product-name";
import { cn } from "@/lib/utils";

export interface LabelData {
  id: string;
  code: string;
  brand: string;
  model: string;
  styleCode: string | null;
  size: string;
  grade: string;
  price: number;
  location: string | null;
  /** QR (SVG markup, generated on the server from our own URL). */
  svg: string;
}

type Format = "thermal" | "sheet";

const FORMATS: Record<Format, { label: string; hint: string }> = {
  thermal: {
    label: 'Thermal roll 2.25" × 1.25"',
    hint: "Most label printers (Rollo, Zebra, Dymo 4XL, Munbyn). Set the printer's paper size to 2.25 × 1.25 in, margins none.",
  },
  sheet: {
    label: 'Letter sheet, 30 per page (2.625" × 1")',
    hint: "Avery 5160 / 8160 address labels on a regular printer. Print at 100% (no 'fit to page').",
  },
};

/**
 * Printable QR labels. Uses the browser's print dialog; only the labels print
 * (the admin around them is hidden with print CSS).
 */
export function LabelSheet({
  labels,
  shopName,
  preselected,
}: {
  labels: LabelData[];
  shopName: string;
  preselected: boolean;
}) {
  const [format, setFormat] = useState<Format>("thermal");
  const [showPrice, setShowPrice] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(preselected ? labels.map((l) => l.id) : []));
  const [filter, setFilter] = useState("");

  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return f
      ? labels.filter((l) => `${l.brand} ${l.model} ${l.size} ${l.code} ${l.location ?? ""}`.toLowerCase().includes(f))
      : labels;
  }, [labels, filter]);
  const toPrint = labels.filter((l) => selected.has(l.id));

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <style>{`
        @media print {
          @page { size: ${format === "thermal" ? "2.25in 1.25in" : "letter"}; margin: ${format === "thermal" ? "0" : "0.5in 0.19in"}; }
          body * { visibility: hidden !important; }
          #label-print-root, #label-print-root * { visibility: visible !important; }
          #label-print-root { position: absolute; left: 0; top: 0; width: 100%; }
        }
      `}</style>

      <div className="print:hidden">
        <h1 className="font-display text-2xl uppercase tracking-wide text-foreground">QR labels</h1>
        <p className="text-sm text-muted-foreground">
          Each QR opens the pair: staff get Sell / Hold / Price / Move, customers see the product page.
          Pick pairs, choose the label size and print.
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border border-border p-4 sm:grid-cols-2 print:hidden">
        <label className="space-y-1">
          <span className="text-sm font-medium">Label size</span>
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as Format)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            {(Object.keys(FORMATS) as Format[]).map((f) => (
              <option key={f} value={f}>
                {FORMATS[f].label}
              </option>
            ))}
          </select>
          <span className="block text-xs text-muted-foreground">{FORMATS[format].hint}</span>
        </label>
        <div className="space-y-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={showPrice} onChange={(e) => setShowPrice(e.target.checked)} />
            Print the price
          </label>
          <button
            type="button"
            disabled={toPrint.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
          >
            <Printer className="size-4" /> Print {toPrint.length} label{toPrint.length === 1 ? "" : "s"}
          </button>
        </div>
      </div>

      <div className="space-y-2 print:hidden">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter pairs…"
            className="min-w-48 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
          <button type="button" className="text-sm underline" onClick={() => setSelected(new Set(shown.map((l) => l.id)))}>
            Select all shown
          </button>
          <button type="button" className="text-sm underline" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
        {labels.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border py-12 text-center text-sm text-muted-foreground">No pairs in stock.</p>
        ) : (
          <ul className="max-h-96 divide-y divide-border overflow-auto rounded-xl border border-border">
            {shown.map((l) => (
              <li key={l.id}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-secondary/50">
                  <input type="checkbox" checked={selected.has(l.id)} onChange={() => toggle(l.id)} />
                  <span className="min-w-0 flex-1 truncate">
                    {pairName(l)} · <b>{l.size}</b> · {l.grade}
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">{l.code}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Preview on screen + what prints */}
      <div
        id="label-print-root"
        className={cn(
          format === "sheet"
            ? "grid grid-cols-3 gap-x-[0.125in] print:gap-y-0"
            : "flex flex-wrap gap-3 print:block print:gap-0",
        )}
      >
        {toPrint.map((l) => (
          <Label key={l.id} l={l} format={format} showPrice={showPrice} shopName={shopName} />
        ))}
      </div>
    </div>
  );
}

function Label({ l, format, showPrice, shopName }: { l: LabelData; format: Format; showPrice: boolean; shopName: string }) {
  const thermal = format === "thermal";
  return (
    <div
      className="flex items-center overflow-hidden bg-white text-black ring-1 ring-border print:ring-0"
      style={{
        width: thermal ? "2.25in" : "2.625in",
        height: thermal ? "1.25in" : "1in",
        padding: thermal ? "0.06in" : "0.05in",
        gap: "0.06in",
        breakAfter: thermal ? "page" : undefined,
        breakInside: "avoid",
        fontFamily: "Arial, Helvetica, sans-serif",
      }}
    >
      <div
        className="shrink-0 [&>svg]:h-full [&>svg]:w-full"
        style={{ width: thermal ? "1.1in" : "0.88in", height: thermal ? "1.1in" : "0.88in" }}
        // QR SVG is generated on our server from our own URL (no user HTML).
        dangerouslySetInnerHTML={{ __html: l.svg }}
      />
      <div className="min-w-0 leading-tight" style={{ fontSize: thermal ? "8pt" : "7pt" }}>
        <div className="truncate font-bold uppercase">{l.brand}</div>
        <div className="line-clamp-2">{l.model}</div>
        <div style={{ fontSize: thermal ? "11pt" : "9pt" }} className="font-bold">
          {l.size} · {l.grade}
        </div>
        {showPrice && <div className="font-bold">${l.price.toLocaleString()}</div>}
        <div className="font-mono" style={{ fontSize: "6.5pt" }}>
          {l.code}
          {l.styleCode ? ` · ${l.styleCode}` : ""}
        </div>
        <div className="truncate" style={{ fontSize: "6pt" }}>
          {shopName}
        </div>
      </div>
    </div>
  );
}
