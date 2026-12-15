"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { completePickup } from "@/lib/actions/admin-orders";

export function HandoverForm({ orderId, cardholder }: { orderId: string; cardholder: string | null }) {
  const router = useRouter();
  const [idName, setIdName] = useState("");
  const [matches, setMatches] = useState(false);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();

  return (
    <form
      className="space-y-3 rounded-xl border border-border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await completePickup({ orderId, idName, idMatches: matches, note: note || undefined });
          if (res.ok) {
            toast.success(res.message ?? "Handed over.");
            router.refresh();
          } else toast.error(res.message ?? "Couldn't save.");
        });
      }}
    >
      <p className="text-sm font-medium">Check a photo ID before handing it over</p>
      <label className="block space-y-1">
        <span className="text-sm">Last name on the ID</span>
        <input
          value={idName}
          onChange={(e) => setIdName(e.target.value)}
          required
          minLength={2}
          maxLength={100}
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
        />
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={matches} onChange={(e) => setMatches(e.target.checked)} className="mt-1" />
        <span>The ID matches the name on the card{cardholder ? ` (${cardholder})` : ""}.</span>
      </label>
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        placeholder="Note (optional)"
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      <button
        type="submit"
        disabled={pending || !matches || idName.trim().length < 2}
        className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {pending ? "Saving…" : "Handed over"}
      </button>
      <p className="text-xs text-muted-foreground">
        If the ID doesn&rsquo;t match, don&rsquo;t hand it over — someone else may be using a stolen card.
      </p>
    </form>
  );
}
