import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { getShopSettings } from "@/lib/shop-settings";
import { getStoreFeatures } from "@/lib/store-features";
import { shopAddressLine } from "@/lib/shop";
import { DISCOVER } from "@/lib/discover";

export async function SiteFooter() {
  const [shop, features] = await Promise.all([getShopSettings(), getStoreFeatures()]);
  const address = shopAddressLine(shop);
  const year = new Date().getFullYear();
  return (
    <footer className="mt-20 border-t border-border bg-background">
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-6 lg:px-10">

        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            {shop.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo on any https host
              <img src={shop.logoUrl} alt={shop.name} className="h-12 w-auto max-w-full object-contain object-left" />
            ) : (
              <Wordmark className="text-3xl" />
            )}
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              {shop.tagline ?? `${shop.city}’s home for premium sneakers and designer apparel.`}{" "}
              New and pre-owned, one pair at a time.{" "}
              <Link href="/sell" className="text-foreground underline-offset-4 hover:underline">
                And we buy anything.
              </Link>
            </p>
          </div>

          <FooterCol
            title="Shop"
            links={[
              { label: "All", href: "/shop" },
              { label: "Sneakers", href: "/shop?category=sneakers" },
              { label: "Apparel", href: "/shop?category=apparel" },
              ...(features.drops ? [{ label: "Drops", href: "/drops" }] : []),
              ...(features.deals ? [{ label: "Deals", href: "/deals" }] : []),
              { label: DISCOVER.name, href: DISCOVER.href },
            ]}
          />
          <FooterCol
            title="Info"
            links={[
              { label: "About", href: "/about" },
              { label: "Sell to Us — We Buy Anything", href: "/sell" },
              { label: "Contact", href: "/contact" },
            ]}
          />
          <div>
            <h4 className="text-[15px] font-medium text-foreground">
              Follow
            </h4>
            <ul className="mt-4 space-y-2 text-sm">
              {shop.instagramUrl && (
                <li>
                  <Link
                    href={shop.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground transition-colors hover:text-foreground"
                  >
                    Instagram {shop.instagramHandle ?? ""}
                  </Link>
                </li>
              )}
              <li>
                <a
                  href={`mailto:${shop.email}`}
                  className="text-muted-foreground transition-colors hover:text-foreground"
                >
                  {shop.email}
                </a>
              </li>
              {address && <li className="text-muted-foreground">{address}</li>}
              {shop.hours && <li className="text-muted-foreground">{shop.hours}</li>}
            </ul>
          </div>
        </div>

        <p className="mt-12 border-t border-border pt-6 text-center text-xs font-medium text-muted-foreground">
          <Link href="/terms#final" className="hover:underline">
            All sales final. No refunds or returns.
          </Link>
        </p>
        <div className="mt-4 flex flex-col items-start justify-between gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>
            &copy; {year} {shop.name}. All rights reserved.
          </p>
          <nav aria-label="Legal" className="flex items-center gap-4 tracking-wide">
            <Link href="/terms" className="transition-colors hover:text-foreground">
              Terms of Sale
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-foreground">
              Privacy
            </Link>
            <span>{shop.cityLabel}</span>
          </nav>
        </div>
      </div>
    </footer>
  );
}

function FooterCol({
  title,
  links,
}: {
  title: string;
  links: { label: string; href: string }[];
}) {
  return (
    <div>
      <h4 className="text-[15px] font-medium text-foreground">
        {title}
      </h4>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map((l) => (
          <li key={l.label}>
            <Link
              href={l.href}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
