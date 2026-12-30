"use client";

import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { X } from "lucide-react";
import { addCustomerNoteAction, deleteCustomerNoteAction } from "@/lib/actions/admin-customers";
import { useShopTime } from "@/components/shop-provider";

export function CustomerNotes({
  customerId,
  notes,
}: {
  customerId: string;
  notes: { id: string; at: string; body: string }[];
}) {
  const at = useShopTime();
  const [pending, start] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);
  const router = useRouter();

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const body = ref.current?.value ?? "";
    start(async () => {
      const res = await addCustomerNoteAction({ id: customerId, body });
      if (!res.ok) {
        toast.error(res.message ?? "Could not save.");
        return;
      }
      if (ref.current) ref.current.value = "";
      router.refresh();
    });
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <h2 className="mb-2 text-sm font-medium text-foreground">Staff notes</h2>
      <p className="mb-2 text-[11px] text-muted-foreground">Only staff see these.</p>
      <form onSubmit={add} className="space-y-2">
        <textarea
          ref={ref}
          rows={2}
          maxLength={2000}
          placeholder="e.g. Collects Jordan 1s, prefers Saturday pickup"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none"
        />
        <button
          disabled={pending}
          className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
        >
          Add note
        </button>
      </form>
      {notes.length > 0 && (
        <ul className="mt-3 space-y-2">
          {notes.map((n) => (
            <li key={n.id} className="flex items-start justify-between gap-2 rounded-md bg-secondary/60 px-3 py-2 text-sm">
              <span className="whitespace-pre-wrap text-foreground">
                {n.body}
                <span className="block text-[11px] text-muted-foreground">{at(n.at, "dateTime")}</span>
              </span>
              <button
                type="button"
                aria-label="Delete note"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await deleteCustomerNoteAction({ id: n.id, customerId });
                    router.refresh();
                  })
                }
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
