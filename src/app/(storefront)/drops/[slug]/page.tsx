import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getReleaseBySlug } from "@/lib/queries/releases";
import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/product/price";
import { PreorderPanel } from "@/components/product/preorder-panel";

export const revalidate = 120;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const r = await getReleaseBySlug(slug);
  if (!r) return { title: "Not found" };
  const title = r.colorway ? `${r.brand} ${r.model} "${r.colorway}"` : `${r.brand} ${r.model}`;
  return { title: `Pre-order · ${title}`, description: r.description ?? undefined };
}

export default async function ReleasePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const r = await getReleaseBySlug(slug);
  if (!r) notFound();

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-16 pt-8 sm:px-6 lg:px-10">
      <nav className="mb-6 text-xs text-muted-foreground">
        <Link href="/drops" className="hover:text-gold">Drops</Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{r.model}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
        <div className="overflow-hidden rounded-xl border border-border/60">
          <ProductImage path={r.image_url} alt={`${r.brand} ${r.model}`} brand={r.brand} label={r.model} priority sizes="(max-width: 1024px) 100vw, 50vw" />
        </div>

        <div>
          <span className="inline-block rounded-full bg-metallic px-2.5 py-1 font-display text-[10px] uppercase tracking-widest text-black">
            {r.status === "upcoming" ? "Coming soon" : "Pre-order open"}
          </span>
          <p className="mt-4 font-display text-sm uppercase tracking-[0.2em] text-muted-foreground">
            {r.brand}
          </p>
          <h1 className="mt-1 font-display text-3xl uppercase leading-tight text-foreground sm:text-4xl">
            {r.model}
          </h1>
          {r.colorway && <p className="mt-1 text-lg text-muted-foreground">&ldquo;{r.colorway}&rdquo;</p>}
          {r.release_date && (
            <p className="mt-3 text-sm text-gold">
              Drops {new Date(r.release_date).toLocaleDateString(undefined, { dateStyle: "long" })}
            </p>
          )}

          <div className="mt-5">
            <Price amount={Number(r.price)} metallic size="xl" />
          </div>

          <div className="mt-7">
            <PreorderPanel releaseId={r.id} sizes={r.sizes} price={Number(r.price)} />
          </div>

          {r.description && (
            <div className="mt-8 border-t border-border/60 pt-6">
              <h2 className="font-display text-sm uppercase tracking-widest text-foreground">Details</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{r.description}</p>
            </div>
          )}

          <div className="mt-6 rounded-lg border border-border/60 bg-card/40 p-4 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">How pre-orders work</p>
            <p className="mt-1">
              You pay in full now to lock your size. We secure the pair, and you
              pick it up in store on drop day. We&rsquo;ll reach out when it&rsquo;s ready.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
