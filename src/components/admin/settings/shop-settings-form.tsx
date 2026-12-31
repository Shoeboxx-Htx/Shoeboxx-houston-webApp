"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveShopSettings, type ShopSettingsInput } from "@/lib/actions/admin-settings";
import type { ShopSettings } from "@/lib/shop";
import { LogoUploader } from "@/components/admin/settings/logo-uploader";

const field =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:border-ring focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

type FormState = {
  [K in keyof ShopSettingsInput]-?: ShopSettingsInput[K] extends boolean | undefined ? boolean : string;
};

function toForm(s: ShopSettings): FormState {
  return {
    name: s.name,
    shortName: s.shortName,
    tagline: s.tagline ?? "",
    cityLabel: s.cityLabel,
    email: s.email,
    phone: s.phone,
    instagramUrl: s.instagramUrl ?? "",
    instagramHandle: s.instagramHandle ?? "",
    logoUrl: s.logoUrl ?? "",
    street1: s.street1,
    street2: s.street2,
    city: s.city,
    state: s.state,
    zip: s.zip,
    hours: s.hours,
    timezone: s.timezone,
    pickupPromise: s.pickupPromise,
    pickupHoldDays: String(s.pickupHoldDays),
    salesTaxPercent: String(Math.round(s.salesTaxRate * 10000) / 100),
    holdsEnabled: s.holdsEnabled,
    holdDepositUsd: String(s.holdDepositUsd),
    holdHours: String(s.holdHours),
    autoEmailsEnabled: s.autoEmailsEnabled,
    emailGapDays: String(s.emailGapDays),
  };
}

export function ShopSettingsForm({ initial }: { initial: ShopSettings }) {
  const router = useRouter();
  const [f, setF] = useState<FormState>(() => toForm(initial));
  const [pending, start] = useTransition();
  const [logoBusy, setLogoBusy] = useState(false);

  const text = (k: keyof FormState) => ({
    value: f[k] as string,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setF((p) => ({ ...p, [k]: e.target.value })),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const res = await saveShopSettings(f);
      if (res.ok) {
        toast.success(res.message ?? "Saved.");
        router.refresh();
      } else toast.error(res.message ?? "Couldn't save.");
    });
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Section title="Shop" hint="Shown in the header, footer, page titles and every email.">
        <Row>
          <Field label="Shop name">
            <input className={field} required maxLength={80} {...text("name")} />
          </Field>
          <Field label="Short name" hint="Used where space is tight (password emails, labels).">
            <input className={field} required maxLength={40} {...text("shortName")} />
          </Field>
        </Row>
        <Field label="Tagline" hint="One line under the logo in the footer and in search results. Optional.">
          <input className={field} maxLength={200} {...text("tagline")} />
        </Field>
        <Field label="City label" hint='e.g. "Houston, TX"'>
          <input className={field} required maxLength={80} {...text("cityLabel")} />
        </Field>
        <LogoUploader
          value={f.logoUrl}
          savedValue={initial.logoUrl ?? ""}
          onChange={(logoUrl) => setF((p) => ({ ...p, logoUrl }))}
          onBusyChange={setLogoBusy}
        />
      </Section>

      <Section title="Contact">
        <Row>
          <Field label="Email" hint="Reply-to on emails, and where alerts go.">
            <input className={field} type="email" required {...text("email")} />
          </Field>
          <Field label="Phone">
            <input className={field} type="tel" maxLength={30} {...text("phone")} />
          </Field>
        </Row>
        <Row>
          <Field label="Instagram link">
            <input className={field} type="url" placeholder="https://instagram.com/…" {...text("instagramUrl")} />
          </Field>
          <Field label="Instagram handle">
            <input className={field} placeholder="@yourshop" maxLength={40} {...text("instagramHandle")} />
          </Field>
        </Row>
      </Section>

      <Section
        title="Store address and hours"
        hint="Used for pickup instructions, the contact page and as the ship-from address for shipping rates and labels. Shipping stays off until the street and ZIP are filled in."
      >
        <Row>
          <Field label="Street">
            <input className={field} maxLength={120} {...text("street1")} />
          </Field>
          <Field label="Suite / unit">
            <input className={field} maxLength={120} {...text("street2")} />
          </Field>
        </Row>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="City">
            <input className={field} required maxLength={80} {...text("city")} />
          </Field>
          <Field label="State">
            <input className={field} required maxLength={2} {...text("state")} />
          </Field>
          <Field label="ZIP">
            <input className={field} inputMode="numeric" maxLength={10} {...text("zip")} />
          </Field>
        </div>
        <Field label="Hours" hint='e.g. "Mon–Sat 11am–7pm, Sun 12–5pm"'>
          <input className={field} maxLength={300} {...text("hours")} />
        </Field>
        <Field label="Time zone" hint="Sets the store's business day for the daily register check.">
          <input className={field} required maxLength={60} {...text("timezone")} />
        </Field>
      </Section>

      <Section title="Pickup" hint="Pickup is always offered at checkout and pitched as the fastest option.">
        <Field label="Pickup promise" hint='Shown at checkout and in emails, e.g. "Ready within 2 hours during store hours".'>
          <input className={field} required maxLength={140} {...text("pickupPromise")} />
        </Field>
        <Field label="Days a paid pickup is held" hint="Told to the customer in the ready-for-pickup email.">
          <input className={field} type="number" min={1} max={90} required {...text("pickupHoldDays")} />
        </Field>
      </Section>

      <Section title="In-store sales">
        <Field
          label="Sales tax rate (%)"
          hint="Added to cash and tap sales logged in the admin (Houston is 8.25%). Online and QR checkouts use Stripe Tax when it's turned on."
        >
          <input className={field} type="number" step="0.01" min={0} max={20} required {...text("salesTaxPercent")} />
        </Field>
      </Section>

      <Section
        title="Paid holds"
        hint="Shoppers can pay a deposit on the product page to hold a pair for pickup. The deposit counts toward the price. If they don't come, the pair goes back on sale and the deposit isn't refunded (it says so at checkout and in the Terms)."
      >
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={f.holdsEnabled}
            onChange={(e) => setF((p) => ({ ...p, holdsEnabled: e.target.checked }))}
          />
          Offer paid holds on product pages
        </label>
        <Row>
          <Field label="Deposit ($)">
            <input className={field} type="number" step="1" min={1} max={1000} required {...text("holdDepositUsd")} />
          </Field>
          <Field label="Hold length (hours)">
            <input className={field} type="number" min={1} max={72} required {...text("holdHours")} />
          </Field>
        </Row>
      </Section>

      <Section
        title="Customer emails"
        hint="Order, pickup and Hunt List match emails always go out (the customer asked for them). Automatic emails are the optional extras: new pairs in their size and markdowns on pairs they liked. Even when on, they only go to customers who opted in and turned that alert on themselves."
      >
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={f.autoEmailsEnabled}
            onChange={(e) => setF((p) => ({ ...p, autoEmailsEnabled: e.target.checked }))}
          />
          Send automatic emails (off by default)
        </label>
        <Field
          label="Days between automatic emails to one person"
          hint="At most one automatic email per customer in this many days. 14 is a quiet default; 7 is the minimum."
        >
          <input className={field} type="number" min={7} max={90} required {...text("emailGapDays")} />
        </Field>
      </Section>

      <div className="sticky bottom-20 flex justify-end lg:bottom-4">
        <button
          type="submit"
          disabled={pending || logoBusy}
          className="rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground shadow hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save settings"}
        </button>
      </div>
    </form>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-border p-4 sm:p-5">
      <div>
        <h2 className="font-display text-sm uppercase tracking-widest text-foreground">{title}</h2>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
