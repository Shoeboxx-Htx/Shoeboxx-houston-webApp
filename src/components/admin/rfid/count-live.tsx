"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ReaderInput } from "@/components/admin/rfid/reader-input";
import { DeviceCheck } from "@/components/admin/rfid/device-check";
import { closeCountAction, recordReadsAction, reopenCountAction, startCountAction } from "@/lib/actions/rfid";
import { cleanEpc } from "@/lib/rfid/epc";

const FLUSH_MS = 1000;

/**
 * Live count: every read goes into a local set (instant feedback, works
 * offline for a while), and new EPCs are sent to the server in batches
 * once a second. Walk the store with the reader; the report below updates
 * when you refresh or finish.
 */
export function CountLive({
  countId,
  open,
  initialSeen,
  expectedTags,
}: {
  countId: string;
  open: boolean;
  /** EPCs already recorded for this count. */
  initialSeen: string[];
  /** [epc, unitId] for every active tag on an in-stock pair. */
  expectedTags: [string, string][];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const seen = useRef(new Set<string>(initialSeen));
  const queue = useRef<string[]>([]);
  const [unitOf] = useState(() => new Map(expectedTags));
  const [taggedExpected] = useState(() => new Set(expectedTags.map(([, u]) => u)).size);
  const [initialFound] = useState(() => new Set(initialSeen.map((e) => unitOf.get(e)).filter((u): u is string => !!u)));
  const foundUnits = useRef(initialFound);
  const [count, setCount] = useState(initialSeen.length);
  const [found, setFound] = useState(initialFound.size);
  const [sessionReads, setSessionReads] = useState(0);
  const [unsent, setUnsent] = useState(0);
  const [lastEpc, setLastEpc] = useState<string | null>(null);

  const flush = useCallback(async () => {
    if (!queue.current.length) return;
    const batch = queue.current.splice(0, 2000);
    const r = await recordReadsAction({ countId, epcs: batch });
    if (!r.ok) {
      queue.current.unshift(...batch); // retry next tick
      if (r.message) toast.error(r.message);
    }
    setUnsent(queue.current.length);
  }, [countId]);

  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => void flush(), FLUSH_MS);
    return () => clearInterval(t);
  }, [open, flush]);

  const onCodes = (codes: string[]) => {
    let fresh = 0;
    for (const c of codes) {
      const e = cleanEpc(c);
      if (!e) continue;
      queue.current.push(e);
      if (!seen.current.has(e)) {
        seen.current.add(e);
        fresh++;
        const u = unitOf.get(e);
        if (u) foundUnits.current.add(u);
      }
      setLastEpc(e);
    }
    setSessionReads((n) => n + codes.length);
    setCount(seen.current.size);
    setFound(foundUnits.current.size);
    setUnsent(queue.current.length);
    if (fresh && typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(15);
  };

  const finish = () =>
    start(async () => {
      await flush();
      const r = await closeCountAction(countId);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      router.refresh();
    });

  const reopen = () =>
    start(async () => {
      const r = await reopenCountAction(countId);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      router.refresh();
    });

  const pct = taggedExpected ? Math.min(100, Math.round((found / taggedExpected) * 100)) : 0;

  if (!open) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-4 text-sm">
        <span>This count is finished.</span>
        <button type="button" disabled={pending} onClick={reopen} className="rounded-md border border-border px-3 py-1.5">
          Reopen and keep scanning
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-4">
      <ReaderInput onCodes={onCodes} keepFocus big placeholder="Reads appear here. Walk the store with the reader." />
      <DeviceCheck compact />
      <div className="grid grid-cols-3 gap-3 text-center">
        <Stat label="Pairs found" value={`${found.toLocaleString()} / ${taggedExpected.toLocaleString()}`} />
        <Stat label="Tags seen" value={count.toLocaleString()} />
        <Stat label="Reads this visit" value={sessionReads.toLocaleString()} />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-secondary" aria-label={`${pct}% of tagged stock seen`}>
        <div className="h-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        {lastEpc ? (
          <>
            Last: <span className="font-mono">{lastEpc}</span>
          </>
        ) : (
          "Waiting for the first read…"
        )}
        {unsent > 0 ? ` · ${unsent} waiting to upload` : ""}
        {" · "}Pairs found counts tagged in-stock pairs; tags seen also includes unknown tags.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={() => start(async () => { await flush(); router.refresh(); })} className="rounded-md border border-border px-3 py-2 text-sm">
          Refresh report
        </button>
        <button type="button" disabled={pending} onClick={finish} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
          Finish count
        </button>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 p-2">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

export function StartCountForm() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [zone, setZone] = useState("");
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await startCountAction({ zone });
          if (r.ok && r.id) router.push(`/admin/rfid/count/${r.id}`);
          else toast.error(r.message);
        });
      }}
    >
      <input
        value={zone}
        onChange={(e) => setZone(e.target.value)}
        maxLength={60}
        placeholder="Label (optional): Whole store, Back room…"
        className="min-w-0 flex-1 rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      <button disabled={pending} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
        Start a count
      </button>
    </form>
  );
}
