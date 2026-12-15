import Link from "next/link";
import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { InstagramGlyph } from "@/components/brand/icons";
import { getFreshIn, getFeatured } from "@/lib/queries/products";
import { ProductRail } from "@/components/product/product-grid";
import { DropAlertForm } from "@/components/storefront/drop-alert-form";
import { LaceDivider } from "@/components/brand/lace";
import { Reveal } from "@/components/motion/reveal";
import { PersonalRails } from "@/components/storefront/personal-rails";
import { getShopSettings } from "@/lib/shop-settings";

export default async function HomePage() {
  const shop = await getShopSettings();
  const [freshIn, heat] = await Promise.all([getFreshIn(8), getFeatured(8)]);

  return (
    <>
      {/* ---------------------------------------------------------------- Hero */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(80%_60%_at_70%_-10%,rgba(201,162,75,0.12),transparent_60%)]" />
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-2 lg:gap-12 lg:px-8 lg:py-24">
          <div className="order-2 lg:order-1">
            <p className="font-display text-xs uppercase tracking-[0.35em] text-gold">
              {shop.cityLabel} · Est. {shop.shortName}
            </p>
            <h1 className="mt-4 font-display text-5xl uppercase leading-[0.9] text-foreground sm:text-6xl lg:text-7xl">
              Authentic heat.
              <br />
              <span className="text-metallic">One pair</span> at a time.
            </h1>
            <p className="mt-6 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">
              New and certified pre-owned sneakers and designer fits. Every used
              pair inspected, graded, and photographed. When it&rsquo;s gone,
              it&rsquo;s gone.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/shop"
                className="group inline-flex items-center gap-2 rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90"
              >
                Shop all
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/shop?category=sneakers"
                className="inline-flex items-center gap-2 rounded-md border border-border px-6 py-3 font-display text-sm uppercase tracking-widest text-foreground transition-colors hover:border-gold/50 hover:text-gold"
              >
                Sneakers
              </Link>
            </div>
          </div>

          <div className="order-1 lg:order-2">
            <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-2xl border border-gold/20 shadow-2xl">
              <Image
                src="/brand/logo-gold.jpg"
                alt={`${shop.name} logo on a sneaker collage`}
                fill
                priority
                sizes="(max-width: 1024px) 90vw, 460px"
                className="scale-[1.02] object-cover object-center"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <LaceDivider />
      </div>

      {/* --------------------------------------------- Personal rails (if known) */}
      <PersonalRails />

      {/* -------------------------------------------------------------- Fresh In */}
      {freshIn.length > 0 && (
        <Section
          title="Fresh In"
          subtitle="The latest through the door"
          href="/shop?sort=newest"
        >
          <ProductRail products={freshIn} />
        </Section>
      )}

      {/* ------------------------------------------------------------------ Heat */}
      {heat.length > 0 && (
        <Section title="Heat" subtitle="Hand-picked by the shop" href="/shop">
          <ProductRail products={heat} />
        </Section>
      )}

      {/* ----------------------------------------------------- We buy anything */}
      <section className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8">
        <Reveal className="relative overflow-hidden rounded-2xl border border-gold/30 bg-card/40 p-8 sm:p-12">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_80%_at_100%_0%,rgba(201,162,75,0.14),transparent_60%)]" />
          <div className="relative flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <p className="font-display text-xs uppercase tracking-[0.35em] text-gold">
                Sell or trade
              </p>
              <h2 className="mt-3 font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
                We buy <span className="text-metallic">anything</span>
              </h2>
              <p className="mt-3 text-muted-foreground">
                Sneakers, designer, streetwear, bags, accessories — new or worn,
                one piece or a whole closet. Snap a few photos and get a real
                offer, cash or trade. Not sure? Send it anyway.
              </p>
            </div>
            <Link
              href="/sell"
              className="group inline-flex shrink-0 items-center gap-2 rounded-md bg-metallic px-6 py-3 font-display text-sm uppercase tracking-widest text-black transition-opacity hover:opacity-90"
            >
              Get an offer
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </Reveal>
      </section>

      {/* --------------------------------------------------------- Drop alerts */}
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <Reveal className="overflow-hidden rounded-2xl border border-border/60 bg-card/40 p-8 sm:p-12">
          <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <h2 className="font-display text-3xl uppercase leading-none text-foreground sm:text-4xl">
                Never miss a drop
              </h2>
              <p className="mt-3 text-muted-foreground">
                One-of-one inventory moves fast. Get on the list for new
                arrivals and restocks before they hit the grid.
              </p>
            </div>
            <div className="w-full lg:w-auto">
              <DropAlertForm />
              <p className="mt-3 text-xs text-muted-foreground">
                Or follow{" "}
                <Link
                  href={(shop.instagramUrl ?? "/contact")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-gold hover:underline"
                >
                  <InstagramGlyph className="size-3" /> {(shop.instagramHandle ?? "Instagram")}
                </Link>
              </p>
            </div>
          </div>
        </Reveal>
      </section>
    </>
  );
}

function Section({
  title,
  subtitle,
  href,
  children,
}: {
  title: string;
  subtitle: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="mb-6 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-3xl uppercase leading-none text-foreground sm:text-4xl">
            {title}
          </h2>
          <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <Link
          href={href}
          className="group inline-flex shrink-0 items-center gap-1.5 text-sm font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-gold"
        >
          View all
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      {children}
    </section>
  );
}
