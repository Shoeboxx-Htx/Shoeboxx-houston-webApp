import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getShopSettings } from "@/lib/shop-settings";
import { CONDITION_GRADES, CONDITION_META } from "@/lib/constants";
import { ConditionBadge } from "@/components/product/condition-badge";
import { LaceDivider } from "@/components/brand/lace";

export const metadata: Metadata = {
  title: "About",
  description:
    "Shoeboxx Houston — a single-location boutique for premium sneakers and designer apparel. Every used pair inspected, graded, and photographed.",
};

export default async function AboutPage() {
  const shop = await getShopSettings();
  return (
    <div className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid items-center gap-10 lg:grid-cols-2">
        <div>
          <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">
            {shop.cityLabel}
          </p>
          <h1 className="mt-3 font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
            The shop
          </h1>
          <div className="mt-5 space-y-4 text-muted-foreground">
            <p>
              Shoeboxx started the way most good things in this culture do —
              with a love for the shoe. Today we&rsquo;re a single-location
              Houston boutique dealing premium sneakers and designer apparel,
              new and certified pre-owned.
            </p>
            <p>
              Our inventory moves fast. Most pairs are one-of-one — a single
              size, a single story. When it&rsquo;s gone, it&rsquo;s gone.
              That&rsquo;s not a gimmick; it&rsquo;s how a real curator&rsquo;s
              rack works. Every sale is final.
            </p>
          </div>
        </div>

        <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-gold/20 shadow-2xl">
          <Image
            src="/brand/logo-gold.jpg"
            alt={`${shop.name} on a sneaker collage`}
            fill
            sizes="(max-width: 1024px) 90vw, 460px"
            className="scale-[1.02] object-cover object-center"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        </div>
      </div>

      <LaceDivider className="my-14 opacity-70" />

      {/* The standard */}
      <section>
        <h2 className="font-display text-3xl uppercase text-foreground">
          The Shoeboxx standard
        </h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Buying pre-owned should feel like buying certified, not gambling. Every
          used pair we list is inspected in person, graded honestly, and
          photographed as the actual item — soles, insoles, box, and any flaws.
          Transparency is the whole point. If there&rsquo;s a mark, you&rsquo;ll
          see it before you buy.
        </p>

        <div className="mt-8 space-y-3">
          {CONDITION_GRADES.map((g) => {
            const meta = CONDITION_META[g];
            return (
              <div
                key={g}
                className="flex items-start gap-4 rounded-xl border border-border/60 bg-card/30 p-4"
              >
                <ConditionBadge grade={g} />
                <p className="text-sm text-muted-foreground">{meta.meaning}</p>
              </div>
            );
          })}
        </div>
      </section>

      <div className="mt-14 flex flex-wrap gap-3">
        <Link
          href="/shop"
          className="rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black hover:opacity-90"
        >
          Shop the rack
        </Link>
        <Link
          href="/sell"
          className="rounded-md border border-border px-6 py-3 font-display text-sm uppercase tracking-widest text-foreground hover:border-gold/50 hover:text-gold"
        >
          Sell or trade
        </Link>
      </div>
    </div>
  );
}
