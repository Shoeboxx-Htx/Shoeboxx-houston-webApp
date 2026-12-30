"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { X } from "lucide-react";
import { editMyHuntAction } from "@/lib/actions/hunt";
import type { MyHunt } from "@/lib/queries/account";
import { HUNT_CONDITION_LABELS } from "@/lib/constants";
import { useShopTime } from "@/components/shop-provider";

export function MyHuntList({ hunts }: { hunts: MyHunt[] }) {
  const at = useShopTime();
  const [list, setList] = useState(hunts);
  const [pending, start] = useTransition();

  if (list.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-border py-8 text-center text-sm text-muted-foreground">
        Nothing on your Hunt List.{" "}
        <Link href="/discover" className="text-gold hover:underline">
          Browse in your size on Discover
        </Link>
      </p>
    );
  }

  const save = (id: string, patch: { cancel?: boolean; maxPrice?: number | null }) =>
    start(async () => {
      const res = await editMyHuntAction({ id, ...patch });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      if (patch.cancel) setList((l) => l.filter((h) => h.id !== id));
      else setList((l) => l.map((h) => (h.id === id ? { ...h, maxPrice: patch.maxPrice ?? null } : h)));
    });

  return (
    <ul className="space-y-2">
      {list.map((h) => (
        <li key={h.id} className="flex flex-col gap-2 rounded-lg border border-border/60 bg-card/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm text-foreground">
              {h.slug ? (
                <Link href={`/product/${h.slug}`} className="hover:text-gold">
                  {h.title}
                </Link>
              ) : (
                h.title
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {h.size ? `Size ${h.size}` : "Any size"} · {HUNT_CONDITION_LABELS[h.conditionPref]}
              {h.expiresAt ? ` · until ${at(h.expiresAt)}` : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 sm:justify-end">
            <label className="flex items-center gap-1 text-xs text-muted-foreground">
              Max $
              <input
                type="number"
                min={1}
                defaultValue={h.maxPrice ?? ""}
                placeholder="any"
                disabled={pending}
                onBlur={(e) => {
                  const v = e.target.value ? Number(e.target.value) : null;
                  if (v !== h.maxPrice) save(h.id, { maxPrice: v });
                }}
                className="h-9 w-24 rounded border border-input bg-background px-2 text-sm tabular-nums text-foreground"
              />
            </label>
            <button
              type="button"
              disabled={pending}
              onClick={() => save(h.id, { cancel: true })}
              aria-label="Remove from Hunt List"
              className="grid size-9 place-items-center rounded text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
