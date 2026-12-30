"use client";

import { useTransition } from "react";
import { Mail } from "lucide-react";
import { toast } from "sonner";
import { sendTestEmail } from "@/lib/actions/admin-settings";

/** Sends one email to the signed-in owner and says exactly what Resend said. */
export function TestEmailButton({ to }: { to: string | null }) {
  const [pending, start] = useTransition();
  if (!to) return null;
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const res = await sendTestEmail();
          if (res.ok) toast.success(res.message);
          else toast.error(res.message);
        })
      }
      className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-secondary disabled:opacity-60"
    >
      <Mail className="size-4" /> {pending ? "Sending…" : `Send a test email to ${to}`}
    </button>
  );
}
