"use client";

import { useEffect, useState, useTransition } from "react";
import { BellRing, Check } from "lucide-react";
import { toast } from "sonner";
import {
  huntContextAction,
  joinHuntListAction,
  type HuntContext,
  type JoinHuntInput,
} from "@/lib/actions/hunt";
import { HUNT_CONDITION_LABELS, HUNT_CONDITION_PREFS, type HuntConditionPref } from "@/lib/constants";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none";

/**
 * Join the Hunt List: pick a size (or keep the one given), the condition
 * you'll take and, optionally, the most you'd pay. Known shoppers join in one
 * tap; new ones add an email.
 */
export function HuntJoinForm({
  productId,
  query,
  sizes,
  size: fixedSize,
  source,
  onDone,
  className,
}: {
  productId?: string;
  query?: string;
  /** Size options to choose from (omit with a fixed size, or for "any size"). */
  sizes?: string[];
  size?: string;
  source: NonNullable<JoinHuntInput["source"]>;
  onDone?: () => void;
  className?: string;
}) {
  const [ctx, setCtx] = useState<HuntContext | null>(null);
  const [size, setSize] = useState<string>(fixedSize ?? "");
  const [cond, setCond] = useState<HuntConditionPref>("any");
  const [maxPrice, setMaxPrice] = useState("");
  const [email, setEmail] = useState("");
  const [optIn, setOptIn] = useState(false);
  const [needEmail, setNeedEmail] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const sizesKey = sizes?.join("|") ?? "";
  useEffect(() => {
    const opts = sizesKey ? sizesKey.split("|") : [];
    let live = true;
    huntContextAction(productId)
      .then((c) => {
        if (!live) return;
        setCtx(c);
        if (!fixedSize && opts.length) {
          const mine = c.sizes.find((s) => opts.includes(s));
          if (mine) setSize(mine);
        }
      })
      .catch(() => setCtx({ identified: false, emailHint: null, sizes: [], huntingSizes: [] }));
    return () => {
      live = false;
    };
  }, [productId, fixedSize, sizesKey]);

  const showEmail = needEmail || (ctx !== null && !ctx.identified);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await joinHuntListAction({
        productId,
        query,
        size: size || undefined,
        conditionPref: cond,
        maxPrice: maxPrice ? Number(maxPrice) : undefined,
        email: showEmail ? email : undefined,
        emailOptIn: showEmail ? optIn : false,
        source,
      });
      if (res.ok) {
        setDone(res.message);
        toast.success(res.message);
        onDone?.();
      } else {
        if (res.needEmail) setNeedEmail(true);
        toast.error(res.message);
      }
    });
  };

  if (done) {
    return (
      <p className={cn("flex items-start gap-2 rounded-lg border border-gold/30 bg-gold/5 p-3 text-sm text-foreground", className)}>
        <Check className="mt-0.5 size-4 shrink-0 text-gold" /> {done}
      </p>
    );
  }

  return (
    <form onSubmit={submit} className={cn("space-y-3 text-left", className)}>
      {!fixedSize && sizes && sizes.length > 0 && (
        <div>
          <label htmlFor="hunt-size" className="mb-1 block text-xs text-muted-foreground">
            Size
          </label>
          <select id="hunt-size" value={size} onChange={(e) => setSize(e.target.value)} className={field}>
            <option value="">Any size</option>
            {sizes.map((s) => (
              <option key={s} value={s}>
                {s}
                {ctx?.huntingSizes.includes(s) ? " (already hunting)" : ""}
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset>
        <legend className="mb-1 text-xs text-muted-foreground">Condition you&rsquo;ll take</legend>
        <div className="flex flex-wrap gap-1.5">
          {HUNT_CONDITION_PREFS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cond === c}
              onClick={() => setCond(c)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-xs transition-colors",
                cond === c ? "border-gold bg-gold/10 text-gold" : "border-border text-foreground hover:border-gold/40",
              )}
            >
              {HUNT_CONDITION_LABELS[c]}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <label htmlFor="hunt-max" className="mb-1 block text-xs text-muted-foreground">
          Most you&rsquo;d pay <span className="opacity-70">(optional, we only alert you at or under this)</span>
        </label>
        <div className="relative">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
          <input
            id="hunt-max"
            type="number"
            inputMode="numeric"
            min={1}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className={cn(field, "pl-7 tabular-nums")}
            placeholder="No limit"
          />
        </div>
      </div>

      {showEmail ? (
        <div className="space-y-2">
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@email.com"
            aria-label="Email"
            className={field}
          />
          <label className="flex items-start gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} className="mt-0.5" />
            Also email me other new pairs in my size. Unsubscribe anytime.
          </label>
        </div>
      ) : ctx?.emailHint ? (
        <p className="text-xs text-muted-foreground">Alerts go to {ctx.emailHint}.</p>
      ) : null}

      <button
        type="submit"
        disabled={pending || ctx === null}
        className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-metallic px-5 py-3 font-display text-sm uppercase tracking-widest text-black disabled:opacity-60"
      >
        <BellRing className="size-4" />
        {pending ? "…" : "Get first dibs"}
      </button>
      <p className="text-[11px] leading-relaxed text-muted-foreground">
        When a matching pair comes in, Hunt List members get a private link before it goes public. First to pay gets it.
        We only email when a match comes in. Entries last a year.
      </p>
    </form>
  );
}
