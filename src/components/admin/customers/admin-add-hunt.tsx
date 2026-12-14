"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { adminAddHuntAction } from "@/lib/actions/admin-customers";
import { HUNT_CONDITION_LABELS, HUNT_CONDITION_PREFS, type HuntConditionPref } from "@/lib/constants";

const field =
  "rounded-md border border-input bg-background px-2 py-1.5 text-sm focus-visible:border-ring focus-visible:outline-none";

/** Staff add a pair to this customer's Hunt List (asked in store / by DM). */
export function AdminAddHunt({
  customerId,
  products,
  defaultSize,
}: {
  customerId: string;
  products: { id: string; label: string }[];
  defaultSize?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-3 text-xs font-medium text-primary hover:underline">
        + Add a pair to their Hunt List
      </button>
    );
  }

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      const res = await adminAddHuntAction({
        customerId,
        productId: String(f.get("productId") ?? ""),
        size: String(f.get("size") ?? "") || undefined,
        conditionPref: String(f.get("conditionPref") ?? "any") as HuntConditionPref,
        maxPrice: f.get("maxPrice") ? Number(f.get("maxPrice")) : undefined,
      });
      if (!res.ok) {
        toast.error(res.message ?? "Could not add.");
        return;
      }
      toast.success(res.message ?? "Added.");
      setOpen(false);
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="mt-3 grid gap-2 border-t border-border pt-3 sm:grid-cols-2">
      <select name="productId" required className={`${field} sm:col-span-2`} defaultValue="">
        <option value="" disabled>
          Pick a style…
        </option>
        {products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.label}
          </option>
        ))}
      </select>
      <input name="size" defaultValue={defaultSize ?? ""} placeholder="Size (blank = any)" className={field} />
      <input name="maxPrice" type="number" min={1} placeholder="Max $ (optional)" className={field} />
      <select name="conditionPref" defaultValue="any" className={field}>
        {HUNT_CONDITION_PREFS.map((c) => (
          <option key={c} value={c}>
            {HUNT_CONDITION_LABELS[c]}
          </option>
        ))}
      </select>
      <button
        disabled={pending}
        className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
      >
        {pending ? "Adding…" : "Add"}
      </button>
    </form>
  );
}
