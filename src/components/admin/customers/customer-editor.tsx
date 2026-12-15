"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { updateCustomerAction } from "@/lib/actions/admin-customers";
import { formatPhone } from "@/lib/customers/phone";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function CustomerEditor({
  customer,
}: {
  customer: {
    id: string;
    fullName: string | null;
    phone: string | null;
    shoeSizes: string[];
    apparelSizes: string[];
    emailOptIn: boolean;
    smsOptIn: boolean;
  };
}) {
  const [pending, start] = useTransition();
  const [emailOptOut, setEmailOptOut] = useState(false);
  const [smsOptOut, setSmsOptOut] = useState(false);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const list = (k: string) =>
      String(f.get(k) ?? "")
        .split(/[,\s]+/)
        .filter(Boolean);
    start(async () => {
      const res = await updateCustomerAction({
        id: customer.id,
        fullName: String(f.get("fullName") ?? ""),
        phone: String(f.get("phone") ?? ""),
        shoeSizes: list("shoeSizes"),
        apparelSizes: list("apparelSizes"),
        emailOptOut,
        smsOptOut,
      });
      if (res.ok) toast.success("Saved.");
      else toast.error(res.message ?? "Could not save.");
    });
  };

  return (
    <form onSubmit={submit} className="space-y-3 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-medium text-foreground">Edit profile</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Name
          <input name="fullName" defaultValue={customer.fullName ?? ""} placeholder="Name" className={field} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Phone
          <input name="phone" type="tel" defaultValue={formatPhone(customer.phone)} placeholder="Phone" className={field} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Shoe sizes
          <input name="shoeSizes" defaultValue={customer.shoeSizes.join(", ")} placeholder="e.g. 10, 10.5" className={field} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Clothing sizes
          <input name="apparelSizes" defaultValue={customer.apparelSizes.join(", ")} placeholder="e.g. M, L" className={field} />
        </label>
      </div>
      {(customer.emailOptIn || customer.smsOptIn) && (
        <div className="space-y-1 text-xs text-muted-foreground">
          {customer.emailOptIn && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={emailOptOut} onChange={(e) => setEmailOptOut(e.target.checked)} />
              They asked to stop marketing emails
            </label>
          )}
          {customer.smsOptIn && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={smsOptOut} onChange={(e) => setSmsOptOut(e.target.checked)} />
              They asked to stop texts
            </label>
          )}
        </div>
      )}
      <p className="text-[11px] text-muted-foreground">
        Staff can turn opt-ins off but not on. Customers opt in themselves from their account or a sign-up form.
      </p>
      <button
        disabled={pending}
        className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
