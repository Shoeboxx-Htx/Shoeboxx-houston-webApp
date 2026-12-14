"use client";

import { PasswordInput } from "@/components/ui/password-input";

import Link from "next/link";
import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { customerSignIn, customerSignUp } from "@/lib/actions/account";
import type { ActionState } from "@/lib/actions/subscribe";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-md border border-input bg-background/60 px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "…" : label}
    </button>
  );
}

export function AccountAuthForm({ redirectTo }: { redirectTo?: string }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const action = mode === "signin" ? customerSignIn : customerSignUp;
  const [state, formAction] = useActionState<ActionState | null, FormData>(
    action,
    null,
  );

  return (
    <div className="mx-auto w-full max-w-sm">
      <div className="mb-6 flex rounded-md border border-border p-1">
        {(["signin", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setMode(m)}
            className={cn(
              "flex-1 rounded px-3 py-2 font-display text-xs uppercase tracking-widest transition-colors",
              mode === m ? "bg-secondary text-foreground" : "text-muted-foreground",
            )}
          >
            {m === "signin" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      <form action={formAction} className="space-y-3">
        {redirectTo && <input type="hidden" name="redirectTo" value={redirectTo} />}
        <input name="email" type="email" required autoComplete="email" placeholder="you@email.com" className={field} />
        <PasswordInput
          name="password"
          required
          autoComplete={mode === "signin" ? "current-password" : "new-password"}
          placeholder={mode === "signin" ? "Password" : "Choose a password (8+ chars)"}
          className={field}
        />
        {mode === "signup" && (
          <label className="flex items-start gap-2 text-left text-xs text-muted-foreground">
            <input type="checkbox" name="emailOptIn" value="1" className="mt-0.5 accent-[var(--color-gold,#c9a24b)]" />
            <span>Email me when new pairs land in my size. Unsubscribe anytime.</span>
          </label>
        )}
        {state && !state.ok && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {state.message}
          </p>
        )}
        <Submit label={mode === "signin" ? "Sign in" : "Create account"} />
        {mode === "signup" && (
          <p className="text-center text-xs text-muted-foreground">
            By creating an account you agree to our{" "}
            <Link href="/terms" className="text-gold hover:underline">Terms of Sale</Link> and{" "}
            <Link href="/privacy" className="text-gold hover:underline">Privacy Policy</Link>.
          </p>
        )}
        {mode === "signin" && (
          <p className="text-center text-xs">
            <Link href="/forgot-password" className="text-muted-foreground hover:text-gold hover:underline">
              Forgot password?
            </Link>
          </p>
        )}
      </form>

      <p className="mt-4 text-center text-xs text-muted-foreground">
        {mode === "signin" ? "New here? " : "Already have an account? "}
        <button
          type="button"
          onClick={() => setMode(mode === "signin" ? "signup" : "signin")}
          className="text-gold hover:underline"
        >
          {mode === "signin" ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}
