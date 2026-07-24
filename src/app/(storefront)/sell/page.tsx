import type { Metadata } from "next";
import { Banknote, Search, Handshake } from "lucide-react";
import { InquiryForm } from "@/components/storefront/inquiry-form";
import { LaceDivider } from "@/components/brand/lace";

export const metadata: Metadata = {
  title: "Sell or Trade",
  description:
    "Shoeboxx Houston buys and trades sneakers and designer apparel. Send us what you've got for a fair, fast offer.",
};

const STEPS = [
  {
    icon: Search,
    title: "Send the details",
    body: "Tell us what you have — brand, size, condition, and a few photos. The more detail, the faster the number.",
  },
  {
    icon: Banknote,
    title: "Get a fair offer",
    body: "We know the market. You get a real number — cash or store credit — no lowball games.",
  },
  {
    icon: Handshake,
    title: "Get paid",
    body: "Drop off in Houston or ship it in. Once it's verified, you're paid. Simple.",
  },
];

export default function SellPage() {
  return (
    <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <header className="max-w-2xl">
        <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">
          We buy &amp; trade
        </p>
        <h1 className="mt-3 font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
          Sell your heat
        </h1>
        <p className="mt-4 text-muted-foreground">
          Sitting on pairs you&rsquo;re done with? Shoeboxx buys and trades
          sneakers and designer apparel. Deadstock or worn — if it&rsquo;s clean
          and it&rsquo;s real, we&rsquo;re interested.
        </p>
      </header>

      <div className="mt-10 grid gap-5 sm:grid-cols-3">
        {STEPS.map(({ icon: Icon, title, body }) => (
          <div
            key={title}
            className="rounded-xl border border-border/60 bg-card/40 p-5"
          >
            <Icon className="size-5 text-gold" />
            <h2 className="mt-3 font-display text-sm uppercase tracking-wide text-foreground">
              {title}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {body}
            </p>
          </div>
        ))}
      </div>

      <LaceDivider className="my-12 opacity-70" />

      <div className="rounded-2xl border border-border/60 bg-card/30 p-6 sm:p-8">
        <h2 className="mb-6 font-display text-2xl uppercase text-foreground">
          Make an offer
        </h2>
        <InquiryForm variant="sell" />
      </div>
    </div>
  );
}
