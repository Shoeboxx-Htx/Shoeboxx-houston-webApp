"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { createCustomerAction } from "@/lib/actions/admin-customers";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

export function AddCustomerForm() {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      const res = await createCustomerAction({
        phone: String(f.get("phone") ?? ""),
        email: String(f.get("email") ?? ""),
        fullName: String(f.get("fullName") ?? ""),
        shoeSizes: String(f.get("sizes") ?? "")
          .split(/[,\s]+/)
          .filter(Boolean),
      });
      if (!res.ok || !res.id) {
        toast.error(res.message ?? "Could not save.");
        return;
      }
      setOpen(false);
      router.push(`/admin/customers/${res.id}`);
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger className="rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground">
        New customer
      </DialogTrigger>
      <DialogContent className="admin-theme sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <input name="phone" type="tel" placeholder="Phone" className={field} />
          <input name="email" type="email" placeholder="Email" className={field} />
          <input name="fullName" placeholder="Name (optional)" className={field} />
          <input name="sizes" placeholder="Shoe sizes, e.g. 10.5, 11" className={field} />
          <p className="text-xs text-muted-foreground">
            Phone or email is required. This doesn&rsquo;t sign them up for texts or emails; they opt in themselves.
            If they&rsquo;re already a customer, you&rsquo;ll land on their profile.
          </p>
          <button
            disabled={pending}
            className="w-full rounded-md bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {pending ? "Saving…" : "Save"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
