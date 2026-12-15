"use client";

import { useActionState, useEffect, useState } from "react";
import { useFormStatus } from "react-dom";
import { toast } from "sonner";
import { updateMyProfileAction } from "@/lib/actions/profile";
import type { ActionState } from "@/lib/actions/subscribe";
import { APPAREL_SIZE_RUN, MAX_SAVED_SIZES, SNEAKER_SIZE_RUN } from "@/lib/sizes";
import { formatPhone } from "@/lib/customers/phone";
import { cn } from "@/lib/utils";

export interface ProfileFormValues {
  fullName: string | null;
  phone: string | null;
  shoeSizes: string[];
  apparelSizes: string[];
  emailOptIn: boolean;
  smsOptIn: boolean;
  personalize: boolean;
  alertNewInSize: boolean;
  alertPriceDrops: boolean;
  sendHour: number | null;
}

const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21];
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;

const field =
  "w-full rounded-md border border-input bg-background/60 px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-gold focus-visible:outline-none";

function Save() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="rounded-md bg-metallic px-5 py-2.5 font-display text-sm uppercase tracking-widest text-black disabled:opacity-60"
    >
      {pending ? "Saving…" : "Save"}
    </button>
  );
}

export function SizeChips({
  name,
  options,
  value,
  onChange,
}: {
  name?: string;
  options: readonly string[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((s) => {
        const on = value.includes(s);
        return (
          <button
            key={s}
            type="button"
            aria-pressed={on}
            onClick={() =>
              onChange(on ? value.filter((v) => v !== s) : value.length >= MAX_SAVED_SIZES ? value : [...value, s])
            }
            className={cn(
              "min-w-11 rounded-md border px-2.5 py-1.5 text-sm tabular-nums transition-colors",
              on ? "border-gold bg-gold/10 text-gold" : "border-border text-foreground hover:border-gold/40",
            )}
          >
            {s}
          </button>
        );
      })}
      {name && value.map((v) => <input key={v} type="hidden" name={name} value={v} />)}
    </div>
  );
}

export function ProfileForm({ initial }: { initial: ProfileFormValues }) {
  const [state, action] = useActionState<ActionState | null, FormData>(updateMyProfileAction, null);
  const [shoe, setShoe] = useState(initial.shoeSizes);
  const [apparel, setApparel] = useState(initial.apparelSizes);

  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(state.message);
    else toast.error(state.message);
  }, [state]);

  return (
    <form action={action} className="space-y-5 rounded-xl border border-border/60 bg-card/40 p-5">
      <div>
        <p className="mb-2 text-sm font-medium text-foreground">Your shoe size(s)</p>
        <p className="mb-3 text-xs text-muted-foreground">
          We use these to put pairs in your size first and to alert you. Up to {MAX_SAVED_SIZES}.
        </p>
        <SizeChips name="shoeSizes" options={SNEAKER_SIZE_RUN} value={shoe} onChange={setShoe} />
      </div>
      <div>
        <p className="mb-2 text-sm font-medium text-foreground">Clothing size(s)</p>
        <SizeChips name="apparelSizes" options={APPAREL_SIZE_RUN} value={apparel} onChange={setApparel} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">Name</span>
          <input name="fullName" defaultValue={initial.fullName ?? ""} maxLength={120} className={field} autoComplete="name" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground">Phone (for in-store lookup)</span>
          <input
            name="phone"
            type="tel"
            defaultValue={formatPhone(initial.phone)}
            maxLength={30}
            className={field}
            autoComplete="tel"
          />
        </label>
      </div>
      <div className="space-y-2 text-sm">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="emailOptIn" value="1" defaultChecked={initial.emailOptIn} className="mt-1" />
          <span className="text-foreground">
            Email me new pairs in my size and store news.{" "}
            <span className="text-muted-foreground">Unsubscribe anytime.</span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="smsOptIn" value="1" defaultChecked={initial.smsOptIn} className="mt-1" />
          <span className="text-foreground">
            Text me Hunt List alerts and new pairs in my size.{" "}
            <span className="text-muted-foreground">
              Msg &amp; data rates may apply. Reply STOP to cancel. Consent isn&rsquo;t required to buy.
            </span>
          </span>
        </label>
      </div>
      <fieldset id="personalization" className="space-y-2 border-t border-border/60 pt-4 text-sm">
        <legend className="mb-2 text-sm font-medium text-foreground">Personalization &amp; alerts</legend>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="personalize" value="1" defaultChecked={initial.personalize} className="mt-1" />
          <span className="text-foreground">
            Use my sizes in the shop.{" "}
            <span className="text-muted-foreground">
              Adds a &ldquo;My size&rdquo; shortcut and a &ldquo;New in your size&rdquo; row, using only the
              sizes you saved. Prices are the same for everyone.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="alertNewInSize" value="1" defaultChecked={initial.alertNewInSize} className="mt-1" />
          <span className="text-foreground">
            Email me new pairs in my size.{" "}
            <span className="text-muted-foreground">
              Rarely, only when something new came in. Off unless you turn it on. Needs email updates on.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="alertPriceDrops" value="1" defaultChecked={initial.alertPriceDrops} className="mt-1" />
          <span className="text-foreground">
            Markdown alerts on pairs I liked or am hunting, in my size.{" "}
            <span className="text-muted-foreground">Store-wide markdowns, same price for everyone.</span>
          </span>
        </label>
        <label className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-muted-foreground">Send my emails</span>
          <select
            name="sendHour"
            defaultValue={initial.sendHour == null ? "" : String(initial.sendHour)}
            className="rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground"
          >
            <option value="">in the early evening</option>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                around {hourLabel(h)} (Houston time)
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      <Save />
    </form>
  );
}
