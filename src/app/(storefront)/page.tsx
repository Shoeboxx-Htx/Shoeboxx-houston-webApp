import Link from "next/link";
import Image from "next/image";
import { getCatalog, getFreshIn, getFeatured } from "@/lib/queries/products";
import { ProductRail } from "@/components/product/product-grid";
import { DropAlertForm } from "@/components/storefront/drop-alert-form";
import { Reveal } from "@/components/motion/reveal";
import { PersonalRails } from "@/components/storefront/personal-rails";
import { RailSection } from "@/components/storefront/rail-section";
import { getShopSettings } from "@/lib/shop-settings";
import { resolveImageUrl, SHIMMER_BLUR } from "@/lib/images";
import { CATEGORY_LABELS, type Category } from "@/lib/constants";
import type { ProductWithUnits } from "@/lib/domain/product";

const TILE_CATEGORIES: Category[] = ["sneakers", "apparel", "accessories"];

const QUICK: { label: string; href: string }[] = [
  { label: "High tops", href: "/shop?category=sneakers&height=high" },
  { label: "Mid tops", href: "/shop?category=sneakers&height=mid" },
  { label: "Low tops", href: "/shop?category=sneakers&height=low" },
  { label: "Brand new", href: "/shop?condition=ds" },
  { label: "Pre-owned", href: "/shop?condition=used" },
  { label: "Under $150", href: "/shop?max=150" },
];

const photoOf = (p: ProductWithUnits | undefined) => resolveImageUrl(p?.hero_images?.[0]);

export default async function HomePage() {
  const shop = await getShopSettings();
  const [catalog, freshIn, featured] = await Promise.all([getCatalog(), getFreshIn(10), getFeatured(10)]);

  // Hero: the newest staff pick with a photo; the shop logo until there is one.
  const heroProduct = [...featured, ...freshIn].find((p) => p.hero_images?.length);
  const heroSrc = photoOf(heroProduct);

  const tiles = TILE_CATEGORIES.map((c) => {
    const inCat = catalog.filter((p) => p.category === c);
    return { category: c, count: inCat.length, src: photoOf(inCat.find((p) => p.hero_images?.length)) };
  }).filter((t) => t.count > 0);

  return (
    <>
      {/* ---------------------------------------------------------------- Hero */}
      <section className="mx-auto max-w-[1440px] px-0 sm:px-6 lg:px-10">
        {heroSrc ? (
          <div className="relative aspect-[4/5] w-full overflow-hidden bg-card sm:aspect-[16/9] sm:rounded-md lg:aspect-[21/9]">
            <Image
              src={heroSrc}
              alt={heroProduct ? `${heroProduct.brand} ${heroProduct.model}` : shop.name}
              fill
              priority
              placeholder="blur"
              blurDataURL={SHIMMER_BLUR}
              sizes="(max-width: 1440px) 100vw, 1360px"
              className="object-cover"
            />
          </div>
        ) : (
          // No product photos yet: the shop's logo art, kept to its own shape.
          <div className="relative mx-auto mt-6 aspect-square w-[min(80vw,22rem)] overflow-hidden rounded-md">
            <Image
              src="/brand/logo-gold.jpg"
              alt={`${shop.name} logo`}
              fill
              priority
              sizes="352px"
              className="object-cover"
            />
          </div>
        )}

        <div className="px-4 pb-4 pt-8 text-center sm:px-0 sm:pt-10">
          <p className="text-[15px] font-medium text-foreground">{shop.cityLabel}</p>
          <h1 className="mt-2 font-display text-5xl uppercase leading-[0.9] text-foreground sm:text-7xl lg:text-8xl">
            One pair at a time
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-foreground/85 sm:text-base">
            New and pre-owned sneakers and designer pieces. Every pair checked, graded and photographed.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/shop?sort=newest" className="btn-pill">
              Shop new
            </Link>
            <Link href="/shop?category=sneakers" className="btn-pill btn-pill-outline">
              Sneakers
            </Link>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- Fresh In */}
      {freshIn.length > 0 && (
        <RailSection title="Just in" href="/shop?sort=newest">
          <ProductRail products={freshIn} />
        </RailSection>
      )}

      {/* ------------------------------------------- New in your size (if known) */}
      <PersonalRails />

      {/* ------------------------------------------------------- Shop by category */}
      {tiles.length > 1 && (
        <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
          <h2 className="mb-5 text-2xl font-medium tracking-tight text-foreground">Shop by category</h2>
          <div className="no-scrollbar -mx-4 flex snap-x gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0">
            {tiles.map((t) => (
              <Link
                key={t.category}
                href={`/shop?category=${t.category}`}
                className="group relative aspect-[4/5] w-[72vw] shrink-0 snap-start overflow-hidden rounded-md bg-card sm:w-auto"
              >
                {!t.src && (
                  <span className="absolute inset-0 flex items-center justify-center font-display text-5xl uppercase text-foreground/10">
                    {CATEGORY_LABELS[t.category]}
                  </span>
                )}
                {t.src && (
                  <Image
                    src={t.src}
                    alt=""
                    fill
                    sizes="(max-width: 640px) 72vw, 33vw"
                    className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                )}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent p-5 pt-16">
                  <span className="btn-pill px-5 py-2 text-sm">{CATEGORY_LABELS[t.category]}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ------------------------------------------------------- Quick finders */}
      <section className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 lg:px-10">
        <h2 className="mb-4 text-2xl font-medium tracking-tight text-foreground">Find your pair</h2>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {QUICK.map((q) => (
            <Link key={q.label} href={q.href} className="chip">
              {q.label}
            </Link>
          ))}
        </div>
      </section>

      {/* ------------------------------------------------------------ Staff picks */}
      {featured.length > 0 && (
        <RailSection title="Staff picks" href="/shop">
          <ProductRail products={featured} />
        </RailSection>
      )}

      {/* ----------------------------------------------------- We buy anything */}
      <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6 lg:px-10">
        <Reveal className="rounded-md bg-card px-6 py-14 text-center sm:px-12 sm:py-20">
          <p className="text-[15px] font-medium text-foreground">Sell or trade</p>
          <h2 className="mt-2 font-display text-4xl uppercase leading-[0.95] text-foreground sm:text-6xl">
            We buy anything
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-[15px] text-foreground/85 sm:text-base">
            Sneakers, designer, streetwear, bags. Send a few photos and get a real offer, cash or trade.
          </p>
          <Link href="/sell" className="btn-pill mt-6">
            Get an offer
          </Link>
        </Reveal>
      </section>

      {/* --------------------------------------------------------- Drop alerts */}
      <section className="mx-auto max-w-[1440px] px-4 pb-6 pt-10 sm:px-6 lg:px-10">
        <div className="flex flex-col items-start justify-between gap-6 border-t border-border pt-10 lg:flex-row lg:items-center">
          <div className="max-w-xl">
            <h2 className="text-2xl font-medium tracking-tight text-foreground">Hear about new arrivals</h2>
            <p className="mt-1 text-[15px] text-muted-foreground">
              Occasional emails about new arrivals. Unsubscribe any time.
            </p>
          </div>
          <div className="w-full lg:w-auto">
            <DropAlertForm />
          </div>
        </div>
      </section>
    </>
  );
}
