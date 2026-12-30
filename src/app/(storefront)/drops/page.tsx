import type { Metadata } from "next";
import { calendarDate } from "@/lib/shop-time";
import Link from "next/link";
import { getOpenReleases } from "@/lib/queries/releases";
import { ProductImage } from "@/components/product/product-image";
import { Price } from "@/components/product/price";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { pairName } from "@/lib/product-name";

export const revalidate = 120;
export const metadata: Metadata = {
  title: "Drops & Pre-orders",
  description:
    "Upcoming releases at Shoeboxx Houston — reserve your size, pay in full, pick up in store when it drops.",
};

export default async function DropsPage() {
  const releases = await getOpenReleases();

  return (
    <div className="mx-auto max-w-[1440px] px-4 pb-12 pt-6 sm:px-6 lg:px-10">
      <header className="mb-6 max-w-2xl">
        <h1 className="text-2xl font-medium tracking-tight text-foreground sm:text-[1.75rem]">
          Upcoming drops
        </h1>
        <p className="mt-2 text-[15px] text-muted-foreground">
          Lock in your size before it releases. Pay in full now, we secure the
          pair, and you pick it up in store on drop day.
        </p>
      </header>

      {releases.length === 0 ? (
        <div className="py-24 text-center">
          <p className="text-2xl font-medium text-foreground">No drops right now</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Check back soon — or get on the list from the home page for drop alerts.
          </p>
        </div>
      ) : (
        <Stagger className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {releases.map((r, i) => (
            <StaggerItem key={r.id}>
              <Link
                href={`/drops/${r.slug}`}
                className="group flex flex-col overflow-hidden"
              >
                <div className="relative overflow-hidden">
                  <ProductImage
                    path={r.image_url}
                    alt={pairName(r)}
                    brand={r.brand}
                    label={r.model}
                    priority={i < 3}
                    className="transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                  <span className="absolute left-3 top-3 rounded-full bg-metallic px-2.5 py-1 font-display text-[10px] uppercase tracking-widest text-black">
                    {r.status === "upcoming" ? "Coming soon" : "Pre-order open"}
                  </span>
                </div>
                <div className="flex flex-1 flex-col gap-1 p-4">
                  <p className="font-display text-xs uppercase tracking-widest text-muted-foreground">
                    {r.brand}
                  </p>
                  <h2 className="text-sm font-medium text-foreground">
                    {r.colorway ?? r.model}
                  </h2>
                  {r.release_date && (
                    <p className="text-xs text-muted-foreground">
                      Drops {calendarDate(r.release_date)}
                    </p>
                  )}
                  <div className="mt-2">
                    <Price amount={Number(r.price)} metallic size="md" />
                  </div>
                </div>
              </Link>
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </div>
  );
}
