import type { Metadata } from "next";
import { Banknote, Search, Handshake } from "lucide-react";
import { InquiryForm } from "@/components/storefront/inquiry-form";
import { LaceDivider } from "@/components/brand/lace";
import { TRADE_IN_CREDIT_BONUS } from "@/lib/constants";

export const metadata: Metadata = {
  title: "Sell to Us — We Buy Anything",
  description:
    "Shoeboxx Houston buys anything: sneakers, designer, streetwear, bags, accessories and more. Send a few photos and get a fair, fast offer — cash or trade.",
};

/** What sellers bring in — shown as chips so "anything" feels concrete. */
const WE_BUY = [
  "Sneakers",
  "Designer clothing",
  "Streetwear",
  "Bags & purses",
  "Hats & accessories",
  "Jewelry & watches",
  "Vintage",
  "Collectibles",
  "Whole collections",
];

const STEPS = [
  {
    icon: Search,
    title: "Send the details",
    body: "Tell us what you have and add a few photos — anything goes. The more detail, the faster the number.",
  },
  {
    icon: Banknote,
    title: "Get a fair offer",
    body: `We know the market. You get a real number — cash, or ${Math.round(TRADE_IN_CREDIT_BONUS * 100)}% more in store credit. No lowball games.`,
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
          Sell or trade
        </p>
        <h1 className="mt-3 font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
          We buy <span className="text-metallic">anything</span>
        </h1>
        <p className="mt-4 text-muted-foreground">
          Sneakers, designer, streetwear, bags, accessories — new or worn, one
          piece or a whole closet. If you&rsquo;re not sure whether we&rsquo;d want
          it, <span className="text-foreground">send it anyway</span>. We look at
          everything and come back with a real offer, cash or trade.
        </p>
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Things we buy">
          {WE_BUY.map((item) => (
            <li
              key={item}
              className="rounded-full border border-border/70 px-3 py-1 text-xs text-muted-foreground"
            >
              {item}
            </li>
          ))}
          <li className="rounded-full border border-gold/40 px-3 py-1 text-xs text-gold">
            …and more
          </li>
        </ul>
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
          Get an offer
        </h2>
        <p className="-mt-4 mb-6 text-sm text-muted-foreground">
          Takes two minutes. Add a few photos and we&rsquo;ll reply fast — no
          obligation.
        </p>
        <InquiryForm variant="sell" />
      </div>
    </div>
  );
}
