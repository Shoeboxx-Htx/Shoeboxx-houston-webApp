"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { unsubscribeAction } from "@/lib/actions/unsubscribe";
import type { ActionState } from "@/lib/actions/subscribe";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "Unsubscribing…" : "Unsubscribe"}
    </button>
  );
}

export function UnsubscribeForm({ e, t }: { e: string; t: string }) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(unsubscribeAction, null);

  if (state?.ok) {
    return (
      <p role="status" className="rounded-md border border-gold/30 bg-gold/10 px-4 py-3 text-sm text-foreground">
        {state.message}
      </p>
    );
  }

  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="e" value={e} />
      <input type="hidden" name="t" value={t} />
      {state && !state.ok && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {state.message}
        </p>
      )}
      <Submit />
    </form>
  );
}
