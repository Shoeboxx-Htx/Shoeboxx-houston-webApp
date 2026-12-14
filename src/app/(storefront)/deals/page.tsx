import type { Metadata } from "next";
import Link from "next/link";
import { getActiveDeals } from "@/lib/queries/deals";
import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/product/price";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { getShopSettings } from "@/lib/shop-settings";

export const revalidate = 60;
export const metadata: Metadata = {
  title: "Deals",
  description: "Daily quick-sale deals from Shoeboxx Houston — priced to move, first come first served.",
};

export default async function DealsPage() {
  const shop = await getShopSettings();
  const deals = await getActiveDeals();

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
      <header className="mb-8 max-w-2xl">
        <p className="font-display text-xs uppercase tracking-[0.3em] text-gold">
          Priced to move
        </p>
        <h1 className="mt-3 font-display text-4xl uppercase leading-none text-foreground sm:text-5xl">
          Deals
        </h1>
        <p className="mt-4 text-muted-foreground">
          Quick-sale pairs, refreshed often. First come, first served — DM{" "}
          <Link href={(shop.instagramUrl ?? "/contact")} target="_blank" rel="noopener noreferrer" className="text-gold hover:underline">
            {(shop.instagramHandle ?? "Instagram")}
          </Link>{" "}
          to claim.
        </p>
      </header>

      {deals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-24 text-center">
          <p className="font-display text-2xl uppercase text-foreground">No deals right now</p>
          <p className="mt-2 text-sm text-muted-foreground">Check back — new deals drop daily.</p>
        </div>
      ) : (
        <Stagger className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
          {deals.map((d, i) => (
            <StaggerItem key={d.id}>
              <div className="relative flex flex-col overflow-hidden rounded-xl border border-border/60 bg-card/40">
                <div className="relative">
                  <ProductImage path={d.image_url} alt={d.title} brand={d.brand ?? undefined} label={d.title} priority={i < 4} />
                  {d.sold && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60">
                      <span className="rotate-[-12deg] rounded border-2 border-gold px-4 py-1 font-display text-xl uppercase tracking-widest text-gold">
                        Sold
                      </span>
                    </div>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  {d.brand && (
                    <p className="truncate font-display text-[11px] uppercase tracking-widest text-muted-foreground">{d.brand}</p>
                  )}
                  <h2 className="line-clamp-2 text-sm font-medium text-foreground">{d.title}</h2>
                  {d.size && <p className="text-xs text-muted-foreground">Size {d.size}</p>}
                  <div className="mt-1 flex items-baseline gap-2">
                    <Price amount={Number(d.price)} metallic size="md" />
                    {d.original_price != null && Number(d.original_price) > Number(d.price) && (
                      <span className="price text-xs text-muted-foreground line-through tabular-nums">
                        ${Number(d.original_price).toLocaleString()}
                      </span>
                    )}
                  </div>
                  {d.note && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{d.note}</p>}
                </div>
              </div>
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  );
}
