import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getProductBySlug,
  getRelated,
  getAllLiveSlugs,
} from "@/lib/queries/products";
import {
  isSoldOut,
  productTitle,
  fromPrice,
  availableUnits,
  type ProductWithUnits,
} from "@/lib/domain/product";
import { resolveImageUrl } from "@/lib/images";
import { ProductView } from "@/components/product/product-view";
import { SoldState } from "@/components/product/sold-state";
import { ProductGrid } from "@/components/product/product-grid";
import { JsonLd } from "@/components/seo/json-ld";
import { getSiteUrl } from "@/lib/env";
import { TrackOnMount } from "@/components/customers/track-on-mount";

function productJsonLd(product: ProductWithUnits): Record<string, unknown> {
  const site = getSiteUrl();
  const url = `${site}/product/${product.slug}`;
  const units = availableUnits(product);
  const prices = units.map((u) => u.asking_price);
  const sold = units.length === 0;
  const images = (product.hero_images ?? [])
    .map((p) => resolveImageUrl(p))
    .filter((u): u is string => !!u && u.startsWith("http"));

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productTitle(product),
    description: product.description ?? undefined,
    brand: { "@type": "Brand", name: product.brand },
    category: product.category,
    ...(product.style_code ? { sku: product.style_code } : {}),
    ...(images.length ? { image: images } : {}),
    offers: sold
      ? {
          "@type": "Offer",
          priceCurrency: "USD",
          availability: "https://schema.org/SoldOut",
          url,
        }
      : {
          "@type": "AggregateOffer",
          priceCurrency: "USD",
          lowPrice: Math.min(...prices),
          highPrice: Math.max(...prices),
          offerCount: units.length,
          availability: "https://schema.org/InStock",
          url,
        },
  };
}

export const revalidate = 120;

export async function generateStaticParams() {
  const slugs = await getAllLiveSlugs();
  return slugs.map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) return { title: "Not found" };

  const title = productTitle(product);
  const sold = isSoldOut(product);
  const price = fromPrice(product);
  const description = sold
    ? `${title} — sold. Get on the waitlist for your size at Shoeboxx Houston.`
    : product.description ??
      `${title}${price ? ` from $${price}` : ""} at Shoeboxx Houston.`;

  // OpenGraph image is provided by opengraph-image.tsx (dynamic, branded).
  return {
    title,
    description,
    alternates: { canonical: `${getSiteUrl()}/product/${slug}` },
    openGraph: { title, description, type: "website" },
  };
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  if (!product) notFound();

  // Live product with all units sold -> minimal Sold page (no 404).
  if (isSoldOut(product)) {
    return (
      <>
        <JsonLd data={productJsonLd(product)} />
        <TrackOnMount type="product_view" productId={product.id} brand={product.brand} />
        <SoldState product={product} />
      </>
    );
  }

  const related = await getRelated(product, 4);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-28 pt-8 sm:px-6 lg:px-8 lg:pb-16">
      <JsonLd data={productJsonLd(product)} />
      <TrackOnMount type="product_view" productId={product.id} brand={product.brand} />
      <nav className="mb-6 text-xs text-muted-foreground">
        <Link href="/shop" className="hover:text-gold">
          Shop
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{product.model}</span>
      </nav>

      <ProductView product={product} />

      {related.length > 0 && (
        <section className="mt-20">
          <h2 className="mb-6 font-display text-2xl uppercase text-foreground">
            You might also like
          </h2>
          <ProductGrid products={related} priorityCount={0} />
        </section>
      )}
    </div>
  );
}
