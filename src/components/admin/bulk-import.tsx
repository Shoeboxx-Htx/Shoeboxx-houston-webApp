"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { bulkImportAction, type ImportRow } from "@/lib/actions/admin-import";
import { CONDITION_GRADES } from "@/lib/constants";

interface ParsedRow extends ImportRow {
  valid: boolean;
  error?: string;
}

const SAMPLE = `name\tbrand\tsize\tcondition\tprice\tcost
Air Jordan 1 High Chicago\tJordan\tM 10\tDS\t480\t300
Air Jordan 1 High Chicago\tJordan\tM 10.5\t9/10\t360\t240
Dunk Low Panda\tNike\tM 9\tDS\t135\t95`;

// Header aliases -> canonical field. Order-independent: we map by whichever
// column each name lands in, so any spreadsheet layout works.
const FIELD_ALIASES: Record<keyof ImportRow, string[]> = {
  name: ["name", "title", "product", "model", "item", "shoe", "pair"],
  brand: ["brand", "make", "designer", "label"],
  size: ["size", "sz"],
  condition: ["condition", "cond", "grade"],
  price: ["price", "ask", "asking", "askingprice", "sell", "sellprice", "listprice", "amount"],
  cost: ["cost", "costbasis", "paid", "buy", "buyprice", "purchase", "wholesale"],
};

/** Split one delimited line, honoring simple double-quoted fields. */
function splitLine(line: string, delim: string): string[] {
  if (delim === "\t") return line.split("\t").map((c) => c.trim());
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
      else inQ = !inQ;
    } else if (ch === "," && !inQ) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Build a field -> column-index map from a header row (null if no header). */
function mapHeader(cells: string[]): Partial<Record<keyof ImportRow, number>> | null {
  const map: Partial<Record<keyof ImportRow, number>> = {};
  cells.forEach((cell, i) => {
    const n = norm(cell);
    for (const field of Object.keys(FIELD_ALIASES) as (keyof ImportRow)[]) {
      if (map[field] === undefined && FIELD_ALIASES[field].includes(n)) {
        map[field] = i;
      }
    }
  });
  // A real header must at least identify name + brand.
  return map.name !== undefined && map.brand !== undefined ? map : null;
}

function parse(text: string): ParsedRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return [];
  const delim = lines[0].includes("\t") ? "\t" : ",";

  const headerMap = mapHeader(splitLine(lines[0], delim));
  const body = headerMap ? lines.slice(1) : lines;

  // Positional fallback when there's no recognizable header.
  const pos: Record<keyof ImportRow, number> = {
    name: 0, brand: 1, size: 2, condition: 3, price: 4, cost: 5,
  };
  const col = (headerMap ?? pos) as Partial<Record<keyof ImportRow, number>>;
  const at = (cells: string[], f: keyof ImportRow) => {
    const i = col[f];
    return i === undefined ? "" : (cells[i] ?? "").trim();
  };

  return body.map((line) => {
    const cells = splitLine(line, delim);
    const name = at(cells, "name");
    const brand = at(cells, "brand");
    const size = at(cells, "size");
    const conditionRaw = at(cells, "condition");
    const price = at(cells, "price").replace(/[$,]/g, "");
    const cost = at(cells, "cost").replace(/[$,]/g, "");
    const grade = conditionRaw.toUpperCase() === "DS" ? "DS" : conditionRaw;

    let error: string | undefined;
    if (!name || !brand || !size) error = "missing name/brand/size";
    else if (!CONDITION_GRADES.includes(grade as never))
      error = `bad condition "${conditionRaw}"`;
    else if (!price || Number.isNaN(Number(price)) || Number(price) <= 0)
      error = "bad price";

    return {
      name,
      brand,
      size,
      condition: grade as ImportRow["condition"],
      price: price as unknown as number,
      cost: (cost as unknown as number) || undefined,
      valid: !error,
      error,
    };
  });
}

export function BulkImport() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [isPending, startTransition] = useTransition();
  const rows = useMemo(() => parse(text), [text]);
  const valid = rows.filter((r) => r.valid);
  const invalid = rows.filter((r) => !r.valid);

  const doImport = () => {
    if (valid.length === 0) return;
    startTransition(async () => {
      const res = await bulkImportAction(
        valid.map(({ name, brand, size, condition, price, cost }) => ({
          name,
          brand,
          size,
          condition,
          price,
          cost,
        })),
      );
      if (res.ok) {
        toast.success(
          `Imported ${res.created?.products} products · ${res.created?.units} units (draft).`,
        );
        setText("");
        router.push("/admin/products");
      } else {
        toast.error(res.message ?? "Import failed.");
      }
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-xs font-medium text-foreground">
            Paste rows — columns: name, brand, size, condition, price, cost (TSV or CSV)
          </label>
          <button
            type="button"
            onClick={() => setText(SAMPLE)}
            className="text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            Load sample
          </button>
        </div>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder="Paste from your spreadsheet…"
          className="w-full rounded-md border border-input bg-background px-3 py-2 font-mono text-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </div>

      {rows.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{valid.length}</span> valid
            {invalid.length > 0 && (
              <span className="text-red-600"> · {invalid.length} with errors (skipped)</span>
            )}
          </p>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="border-b border-border bg-secondary/40 text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-medium">Name</th>
                  <th className="px-3 py-2 font-medium">Brand</th>
                  <th className="px-3 py-2 font-medium">Size</th>
                  <th className="px-3 py-2 font-medium">Cond.</th>
                  <th className="px-3 py-2 font-medium">Price</th>
                  <th className="px-3 py-2 font-medium">Cost</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={i}
                    className={cn(
                      "border-b border-border/60 last:border-0",
                      !r.valid && "bg-red-500/5",
                    )}
                  >
                    <td className="px-3 py-2">{r.name || "—"}</td>
                    <td className="px-3 py-2">{r.brand || "—"}</td>
                    <td className="px-3 py-2">{r.size || "—"}</td>
                    <td className="px-3 py-2">{r.condition || "—"}</td>
                    <td className="px-3 py-2 tabular-nums">{String(r.price ?? "—")}</td>
                    <td className="px-3 py-2 tabular-nums">{r.cost != null ? String(r.cost) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <button
            onClick={doImport}
            disabled={isPending || valid.length === 0}
            className="rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-60"
          >
            {isPending ? "Importing…" : `Import ${valid.length} units as draft`}
          </button>
        </>
      )}
    </div>
  );
}
