"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { staffCreditAction } from "@/lib/actions/admin-credit";
import { CREDIT_REASON_LABELS, type CreditReason, type CreditStatus } from "@/lib/constants";
import { useShopTime } from "@/components/shop-provider";

export interface CreditEntryView {
  id: string;
  at: string;
  cents: number;
  reason: CreditReason;
  status: CreditStatus;
  note: string | null;
  orderId: string | null;
}

const KINDS = [
  { value: "spend_in_store", label: "Spend in store" },
  { value: "promo", label: "Give promo credit" },
  { value: "add", label: "Correction: add" },
  { value: "remove", label: "Correction: remove" },
] as const;

function usd(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

/** Admin customer page: balance, history, and staff credit movements. */
export function CustomerCreditPanel({
  customerId,
  postedCents,
  spendableCents,
  pendingInCents,
  entries,
  canEdit,
}: {
  customerId: string;
  postedCents: number;
  spendableCents: number;
  pendingInCents: number;
  entries: CreditEntryView[];
  canEdit: boolean;
}) {
  const at = useShopTime();
  const [kind, setKind] = useState<(typeof KINDS)[number]["value"]>("spend_in_store");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await staffCreditAction({ customerId, amount, kind, note: note || undefined });
      if (!res.ok) {
        toast.error(res.message ?? "Couldn't save.");
        return;
      }
      toast.success(kind === "spend_in_store" ? "Credit spent." : "Saved.");
      setAmount("");
      setNote("");
      router.refresh();
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-medium text-foreground">Store credit</h2>
      <p className="price mt-1 text-2xl font-semibold tabular-nums text-foreground">{usd(postedCents)}</p>
      <p className="text-xs text-muted-foreground">
        {spendableCents !== postedCents && `${usd(spendableCents)} spendable (rest held by an open checkout). `}
        {pendingInCents > 0 && `${usd(pendingInCents)} trade-in credit waiting on drop-off.`}
      </p>

      {canEdit && (
        <form onSubmit={submit} className="mt-3 space-y-2">
          <div className="flex gap-2">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
              className="min-w-0 flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-sm"
            >
              {KINDS.map((k) => (
                <option key={k.value} value={k.value}>
                  {k.label}
                </option>
              ))}
            </select>
            <input
              inputMode="decimal"
              placeholder="$0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              className="w-24 rounded-md border border-input bg-background px-2 py-1.5 text-sm tabular-nums"
              required
            />
          </div>
          <input
            placeholder={kind === "add" || kind === "remove" ? "Why? (required)" : "Note (optional)"}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={300}
            className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm"
          />
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </form>
      )}

      {entries.length > 0 && (
        <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto border-t border-border pt-2 text-xs">
          {entries.map((e) => (
            <li key={e.id} className={"flex justify-between gap-2 " + (e.status === "void" ? "opacity-40 line-through" : "")}>
              <span className="min-w-0 truncate text-muted-foreground">
                {at(e.at)} · {CREDIT_REASON_LABELS[e.reason]}
                {e.status === "pending" && " · pending"}
                {e.note ? ` · ${e.note}` : ""}
              </span>
              <span className="tnum shrink-0 text-foreground">
                {e.cents > 0 ? "+" : "−"}
                {usd(Math.abs(e.cents))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
