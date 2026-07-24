"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { subscribeAction, type ActionState } from "@/lib/actions/subscribe";
import { cn } from "@/lib/utils";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="shrink-0 rounded-md bg-metallic px-5 py-2.5 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "…" : "Notify me"}
    </button>
  );
}

export function DropAlertForm({ className }: { className?: string }) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(
    subscribeAction,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message);
      formRef.current?.reset();
    } else {
      toast.error(state.message);
    }
  }, [state]);

  return (
    <form
      ref={formRef}
      action={formAction}
      className={cn("flex w-full max-w-md gap-2", className)}
    >
      <label htmlFor="drop-email" className="sr-only">
        Email for drop alerts
      </label>
      <input
        id="drop-email"
        name="email"
        type="email"
        required
        autoComplete="email"
        placeholder="you@email.com"
        className="min-w-0 flex-1 rounded-md border border-input bg-background/60 px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
      />
      <SubmitButton />
    </form>
  );
}
