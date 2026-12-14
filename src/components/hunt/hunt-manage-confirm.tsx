"use client";

import { useState, useTransition } from "react";
import { stopHuntFromLinkAction } from "@/lib/actions/hunt-link";

export function HuntManageConfirm({ entryId, sig }: { entryId: string; sig: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (msg) return <p className="mt-4 text-muted-foreground">{msg}</p>;
  return (
    <div className="mt-4 space-y-4">
      <p className="text-muted-foreground">Stop hunting this pair? You won&rsquo;t get alerts for it anymore.</p>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setMsg((await stopHuntFromLinkAction(entryId, sig)).message))}
        className="rounded-md bg-metallic px-5 py-2.5 font-display text-sm uppercase tracking-widest text-black disabled:opacity-60"
      >
        {pending ? "…" : "Stop alerts"}
      </button>
    </div>
  );
}
