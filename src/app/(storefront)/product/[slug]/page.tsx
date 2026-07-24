import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getProductBySlug,
  getRelated,
  getAllLiveSlugs,
} from "@/lib/queries/products";
import { isSoldOut, productTitle, fromPrice } from "@/lib/domain/product";
import { firstImage } from "@/lib/images";
import { ProductView } from "@/components/product/product-view";
import { SoldState } from "@/components/product/sold-state";
import { ProductGrid } from "@/components/product/product-grid";
import { getSiteUrl } from "@/lib/env";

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
  const hero = firstImage(product.hero_images) ?? `${getSiteUrl()}/brand/logo-gold.jpg`;
  const description = sold
    ? `${title} — sold. Get on the waitlist for your size at Shoeboxx Houston.`
    : product.description ??
      `${title}${price ? ` from $${price}` : ""} at Shoeboxx Houston.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      images: [{ url: hero, width: 1200, height: 1200, alt: title }],
    },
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
    return <SoldState product={product} />;
  }

  const related = await getRelated(product, 4);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-28 pt-8 sm:px-6 lg:px-8 lg:pb-16">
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
