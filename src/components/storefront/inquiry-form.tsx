"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { submitInquiryAction } from "@/lib/actions/inquiry";
import type { ActionState } from "@/lib/actions/subscribe";

const field =
  "w-full rounded-md border border-input bg-background px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold";
const labelCls = "mb-1.5 block font-display text-xs uppercase tracking-widest text-foreground";

function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90 disabled:opacity-60"
    >
      {pending ? "Sending…" : label}
    </button>
  );
}

export function InquiryForm({
  variant,
  submitLabel,
}: {
  variant: "sell" | "contact";
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState<ActionState | null, FormData>(
    submitInquiryAction,
    null,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [offerType, setOfferType] = useState<"sell" | "trade">("sell");

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(state.message);
      formRef.current?.reset();
    } else {
      toast.error(state.message);
    }
  }, [state]);

  const isSell = variant === "sell";

  return (
    <form ref={formRef} action={formAction} className="space-y-5">
      <input type="hidden" name="type" value={isSell ? offerType : "contact"} />

      {isSell && (
        <div>
          <span className={labelCls}>I want to</span>
          <div className="flex gap-2">
            {(["sell", "trade"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setOfferType(t)}
                className={cn(
                  "rounded-md border px-4 py-2 text-xs font-medium uppercase tracking-wide transition-colors",
                  offerType === t
                    ? "border-gold/50 bg-gold/10 text-gold"
                    : "border-border text-muted-foreground hover:text-foreground",
                )}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="name">
            Name
          </label>
          <input id="name" name="name" required className={field} autoComplete="name" />
        </div>
        <div>
          <label className={labelCls} htmlFor="email">
            Email
          </label>
          <input id="email" name="email" type="email" required className={field} autoComplete="email" />
        </div>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="phone">
            Phone <span className="text-muted-foreground">(optional)</span>
          </label>
          <input id="phone" name="phone" className={field} autoComplete="tel" />
        </div>
        {isSell && (
          <div>
            <label className={labelCls} htmlFor="askingPrice">
              Asking price <span className="text-muted-foreground">(optional)</span>
            </label>
            <input
              id="askingPrice"
              name="askingPrice"
              type="number"
              min={0}
              inputMode="numeric"
              placeholder="$"
              className={cn(field, "tabular-nums")}
            />
          </div>
        )}
      </div>

      {isSell && (
        <div>
          <label className={labelCls} htmlFor="item">
            What are you offering?
          </label>
          <textarea
            id="item"
            name="item"
            rows={3}
            required
            placeholder="Brand, model, colorway, size, condition (e.g. Jordan 4 Bred, size 10, worn twice)"
            className={field}
          />
        </div>
      )}

      <div>
        <label className={labelCls} htmlFor="message">
          {isSell ? "Anything else? (optional)" : "Message"}
        </label>
        <textarea
          id="message"
          name="message"
          rows={isSell ? 3 : 5}
          required={!isSell}
          placeholder={
            isSell
              ? "Flaws, box status, how many pairs…"
              : "How can we help?"
          }
          className={field}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Prefer DMs? Reach us on Instagram — we reply fast.
      </p>

      <Submit label={submitLabel ?? (isSell ? "Send offer" : "Send message")} />
    </form>
  );
}
