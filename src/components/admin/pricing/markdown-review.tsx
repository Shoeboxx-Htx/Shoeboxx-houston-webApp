"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { applyUnitPriceAction, runMarkdownReviewAction } from "@/lib/actions/admin-pricing";
import type { MarkdownItem } from "@/lib/pricing/engine";

function usd(n: number) {
  return `$${Math.round(n).toLocaleString()}`;
}

export function RunReviewButton({ label = "Run review now" }: { label?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await runMarkdownReviewAction();
          if (!res.ok) toast.error(res.message);
          else {
            toast.success(res.count ? `${res.count} pairs to review.` : "Nothing overdue.");
            router.refresh();
          }
        })
      }
      className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
    >
      {pending ? "Reviewing…" : label}
    </button>
  );
}

/** The weekly markdown review: per pair, the schedule and a one-tap apply. */
export function MarkdownList({ items, canEdit }: { items: MarkdownItem[]; canEdit: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [done, setDone] = useState<Record<string, number>>({});

  const apply = (unitId: string, price: number) =>
    start(async () => {
      const res = await applyUnitPriceAction({ unitId, price, source: "markdown" });
      if (!res.ok) {
        toast.error(res.message);
        return;
      }
      setDone((d) => ({ ...d, [unitId]: price }));
      toast.success(`Now ${usd(price)}.`);
      router.refresh();
    });

  return (
    <ul className="divide-y divide-border">
      {items.map((i) => (
        <li key={i.unit_id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
          <div className="min-w-0">
            <Link href={`/admin/products/${i.product_id}`} className="font-medium text-foreground hover:underline">
              {i.title}
            </Link>
            <p className="text-xs text-muted-foreground">
              Size {i.size} · {i.grade} · {i.days_listed}d listed (usually ~{i.expected_days}d) · now {usd(i.current_price)}
              {i.cost != null && ` · cost ${usd(i.cost)}`}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">{i.reason}</p>
            <p className="mt-1 text-xs tabular-nums text-foreground">
              {i.steps.map((s) => `${s.afterDays === 0 ? "now" : `day ${s.afterDays}`}: ${usd(s.price)}`).join("  →  ")}
            </p>
          </div>
          {canEdit && i.steps[0] && (
            done[i.unit_id] != null ? (
              <span className="text-xs text-green-600">Marked down to {usd(done[i.unit_id])}</span>
            ) : (
              <button
                type="button"
                disabled={pending}
                onClick={() => apply(i.unit_id, i.steps[0].price)}
                className="shrink-0 rounded-md border border-border px-3 py-1.5 text-xs hover:bg-secondary disabled:opacity-60"
              >
                Mark down to {usd(i.steps[0].price)}
              </button>
            )
          )}
        </li>
      ))}
    </ul>
  );
}
