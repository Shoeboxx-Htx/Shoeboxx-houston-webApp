"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ReaderInput } from "@/components/admin/rfid/reader-input";
import { MarkSoldDialog } from "@/components/admin/mark-sold-dialog";
import {
  issueOurEpcAction,
  linkTagAction,
  lookupCodeAction,
  retireTagAction,
  searchUnitsAction,
  type LookupResult,
  type UnitHit,
} from "@/lib/actions/rfid";

const usd = (n: number) => `$${Math.round(n).toLocaleString()}`;

/**
 * Receive / sell / look up with a reader. Scan a tag:
 *   - on a pair -> what it is, mark it sold, take the tag off
 *   - new tag   -> decode it, suggest pairs (same GTIN), link it
 * A barcode or typed text finds pairs too, and any pair can get one of our
 * own tag numbers to write to a blank label.
 */
export function ScanPanel({ canLink, canSell }: { canLink: boolean; canSell: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState<string | null>(null);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [search, setSearch] = useState("");
  const [searchHits, setSearchHits] = useState<UnitHit[] | null>(null);
  const [issued, setIssued] = useState<{ unitId: string; epc: string } | null>(null);

  const lookup = (raw: string) =>
    start(async () => {
      setCode(raw);
      setSearchHits(null);
      setIssued(null);
      const r = await lookupCodeAction(raw);
      setResult(r);
      if (!r.ok) toast.error(r.message ?? "Lookup failed.");
    });

  const link = (unitId: string, move = false) =>
    start(async () => {
      if (!result?.decoded?.epc) return;
      const r = await linkTagAction({ epc: result.decoded.epc, unitId, move });
      if (r.needsMove) {
        if (window.confirm(r.message)) link(unitId, true);
        return;
      }
      if (r.ok) {
        toast.success(r.message);
        lookup(result.decoded.epc);
      } else toast.error(r.message);
    });

  const retire = () =>
    start(async () => {
      if (!result?.decoded?.epc) return;
      const r = await retireTagAction(result.decoded.epc);
      if (r.ok) {
        toast.success(r.message);
        lookup(result.decoded.epc);
      } else toast.error(r.message);
    });

  const issue = (unitId: string) =>
    start(async () => {
      const r = await issueOurEpcAction(unitId);
      if (r.ok && r.epc) {
        setIssued({ unitId, epc: r.epc });
        toast.success(r.message);
      } else toast.error(r.message);
    });

  const isTag = result?.kind === "epc" && !!result.decoded?.epc;
  const unlinkedTag = isTag && !result?.unit;

  return (
    <div className="space-y-4">
      <ReaderInput onCodes={(codes) => lookup(codes[codes.length - 1])} />
      {pending && <p className="text-xs text-muted-foreground">Looking…</p>}

      {result?.ok && code && (
        <div className="space-y-4 rounded-xl border border-border bg-card p-4">
          {isTag && result.decoded && (
            <div className="text-xs text-muted-foreground">
              <span className="font-mono text-foreground">{result.decoded.epc}</span>
              {result.decoded.scheme ? ` · ${result.decoded.scheme}` : " · not a standard (GS1) tag"}
              {result.decoded.gtin ? ` · GTIN ${result.decoded.gtin.replace(/^0+/, "")}` : ""}
              {result.decoded.serial ? ` · serial ${result.decoded.serial}` : ""}
            </div>
          )}

          {result.unit && (
            <UnitRow unit={result.unit}>
              {canSell && result.unit.status === "available" && (
                <MarkSoldDialog
                  unitId={result.unit.unitId}
                  size={result.unit.size}
                  askingPrice={result.unit.askingPrice}
                  onDone={() => {
                    router.refresh();
                    lookup(code);
                  }}
                />
              )}
              {canLink && isTag && (
                <button type="button" onClick={retire} className="rounded-md border border-border px-2.5 py-1.5 text-xs">
                  Take tag off
                </button>
              )}
            </UnitRow>
          )}

          {unlinkedTag && (
            <p className="text-sm font-medium text-foreground">
              New tag. {canLink ? "Which pair is it on?" : "Ask someone with inventory access to link it."}
            </p>
          )}
          {result.message && <p className="text-sm text-muted-foreground">{result.message}</p>}

          {(result.suggestions?.length ?? 0) > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                {unlinkedTag ? "Same product in stock (untagged first)" : "Pairs"}
              </p>
              {result.suggestions!.map((u) => (
                <UnitRow key={u.unitId} unit={u}>
                  {canLink && unlinkedTag && <LinkButton onClick={() => link(u.unitId)} />}
                  {canLink && !isTag && (
                    <button type="button" onClick={() => issue(u.unitId)} className="rounded-md border border-border px-2.5 py-1.5 text-xs">
                      New tag number
                    </button>
                  )}
                  {canSell && !isTag && u.status === "available" && (
                    <MarkSoldDialog unitId={u.unitId} size={u.size} askingPrice={u.askingPrice} onDone={() => lookup(code)} />
                  )}
                </UnitRow>
              ))}
            </div>
          )}

          {canLink && unlinkedTag && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                start(async () => setSearchHits(await searchUnitsAction(search)));
              }}
            >
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Find the pair: brand, model, colorway, style code"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <button className="rounded-md border border-border px-3 text-sm">Find</button>
            </form>
          )}
          {searchHits && (
            <div className="space-y-2">
              {searchHits.length === 0 && <p className="text-sm text-muted-foreground">No pairs in stock match that.</p>}
              {searchHits.map((u) => (
                <UnitRow key={u.unitId} unit={u}>
                  <LinkButton onClick={() => link(u.unitId)} />
                </UnitRow>
              ))}
            </div>
          )}

          {issued && (
            <div className="rounded-md border border-primary/40 bg-primary/5 p-3 text-sm">
              <p className="font-medium">Write this to a blank tag, then stick it on the pair:</p>
              <p className="mt-1 select-all break-all font-mono text-base">{issued.epc}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Use the reader&rsquo;s app (Write EPC). It&rsquo;s already linked: once written, scanning it shows this
                pair.
              </p>
            </div>
          )}

          {!result.unit && !(result.suggestions?.length) && !unlinkedTag && !result.message && (
            <p className="text-sm text-muted-foreground">Nothing in stock matches that.</p>
          )}
        </div>
      )}
    </div>
  );
}

function LinkButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground">
      Link tag here
    </button>
  );
}

function UnitRow({ unit, children }: { unit: UnitHit; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/60 px-3 py-2">
      <div className="min-w-0">
        <Link href={`/admin/products/${unit.productId}`} className="font-medium text-foreground hover:underline">
          {unit.title}
        </Link>
        <p className="text-xs text-muted-foreground">
          Size {unit.size} · {unit.grade} · <span className="tabular-nums">{usd(unit.askingPrice)}</span> ·{" "}
          <span className={unit.status === "available" ? "" : "font-medium text-amber-600"}>{unit.status}</span> ·{" "}
          {unit.tags === 0 ? "no tag" : `${unit.tags} tag${unit.tags === 1 ? "" : "s"}`}
        </p>
      </div>
      <div className="flex shrink-0 gap-1.5">{children}</div>
    </div>
  );
}
