"use client";

import { PasswordInput } from "@/components/ui/password-input";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { requestPasswordReset, updatePassword } from "@/lib/actions/password";
import type { ActionState } from "@/lib/actions/subscribe";

const field =
  "w-full rounded-md border border-input bg-background/60 px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold";

function Submit({ label, pendingLabel }: { label: string; pendingLabel: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

function Notice({ state }: { state: ActionState | null }) {
  if (!state) return null;
  return (
    <p
      role={state.ok ? "status" : "alert"}
      className={
        state.ok
          ? "rounded-md border border-gold/30 bg-gold/10 px-3 py-2 text-sm text-foreground"
          : "rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
      }
    >
      {state.message}
    </p>
  );
}

export function ForgotPasswordForm({ backHref }: { backHref: string }) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(
    requestPasswordReset,
    null,
  );

  return (
    <div className="mx-auto w-full max-w-sm">
      {state?.ok ? (
        <Notice state={state} />
      ) : (
        <form action={formAction} className="space-y-3">
          <label htmlFor="email" className="sr-only">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            autoFocus
            placeholder="you@email.com"
            className={field}
          />
          <Notice state={state} />
          <Submit label="Send reset link" pendingLabel="Sending…" />
        </form>
      )}
      <p className="mt-6 text-center text-xs text-muted-foreground">
        <Link href={backHref} className="text-gold hover:underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

/**
 * New-password form. With tokenHash (from the email link) it only asks for the
 * new password; signed in without a token, it also asks for the current one.
 */
export function ResetPasswordForm({ tokenHash }: { tokenHash?: string }) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(
    updatePassword,
    null,
  );

  return (
    <div className="mx-auto w-full max-w-sm">
      <form action={formAction} className="space-y-3">
        {tokenHash ? (
          <input type="hidden" name="tokenHash" value={tokenHash} />
        ) : (
          <>
            <label htmlFor="currentPassword" className="sr-only">
              Current password
            </label>
            <PasswordInput
              id="currentPassword"
              name="currentPassword"
              required
              autoComplete="current-password"
              placeholder="Current password"
              className={field}
            />
          </>
        )}
        <label htmlFor="password" className="sr-only">
          New password
        </label>
        <PasswordInput
          id="password"
          name="password"
          required
          minLength={8}
          maxLength={72}
          autoComplete="new-password"
          autoFocus={!!tokenHash}
          placeholder="New password (8+ characters)"
          className={field}
        />
        <label htmlFor="confirm" className="sr-only">
          Confirm new password
        </label>
        <PasswordInput
          id="confirm"
          name="confirm"
          required
          minLength={8}
          maxLength={72}
          autoComplete="new-password"
          placeholder="Confirm new password"
          className={field}
        />
        <Notice state={state} />
        {state && !state.ok && tokenHash && /expired|invalid/i.test(state.message) && (
          <p className="text-center text-sm">
            <Link href="/forgot-password" className="text-gold hover:underline">
              Send me a new link
            </Link>
          </p>
        )}
        <Submit label="Save new password" pendingLabel="Saving…" />
      </form>
    </div>
  );
}
