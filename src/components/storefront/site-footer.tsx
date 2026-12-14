import Link from "next/link";
import { Wordmark } from "@/components/brand/wordmark";
import { LaceDivider } from "@/components/brand/lace";
import { getShopSettings } from "@/lib/shop-settings";
import { shopAddressLine } from "@/lib/shop";

export async function SiteFooter() {
  const shop = await getShopSettings();
  const address = shopAddressLine(shop);
  const year = new Date().getFullYear();
  return (
    <footer className="mt-24 border-t border-border/60 bg-background">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <LaceDivider className="mb-12 opacity-70" />

        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            {shop.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo on any https host
              <img src={shop.logoUrl} alt={shop.name} className="h-12 w-auto" />
            ) : (
              <Wordmark className="text-3xl" />
            )}
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              {shop.tagline ?? `${shop.city}’s home for premium sneakers and designer apparel.`}
              New and certified pre-owned — one pair at a time.{" "}
              <Link href="/sell" className="text-gold hover:underline">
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
              { label: "Drops", href: "/drops" },
              { label: "Deals", href: "/deals" },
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
            <h4 className="font-display text-sm uppercase tracking-widest text-foreground">
              Follow
            </h4>
            <ul className="mt-4 space-y-2 text-sm">
              {shop.instagramUrl && (
                <li>
                  <Link
                    href={shop.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-muted-foreground transition-colors hover:text-gold"
                  >
                    Instagram {shop.instagramHandle ?? ""}
                  </Link>
                </li>
              )}
              <li>
                <a
                  href={`mailto:${shop.email}`}
                  className="text-muted-foreground transition-colors hover:text-gold"
                >
                  {shop.email}
                </a>
              </li>
              {address && <li className="text-muted-foreground">{address}</li>}
              {shop.hours && <li className="text-muted-foreground">{shop.hours}</li>}
            </ul>
          </div>
        </div>

        <p className="mt-12 border-t border-border/40 pt-6 text-center text-xs font-medium uppercase tracking-widest text-gold/80">
          <Link href="/terms#final" className="hover:underline">
            All sales final · No refunds or returns
          </Link>
        </p>
        <div className="mt-4 flex flex-col items-start justify-between gap-2 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p>
            &copy; {year} {shop.name}. All rights reserved.
          </p>
          <nav aria-label="Legal" className="flex items-center gap-4 tracking-wide">
            <Link href="/terms" className="transition-colors hover:text-gold">
              Terms of Sale
            </Link>
            <Link href="/privacy" className="transition-colors hover:text-gold">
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
      <h4 className="font-display text-sm uppercase tracking-widest text-foreground">
        {title}
      </h4>
      <ul className="mt-4 space-y-2 text-sm">
        {links.map((l) => (
          <li key={l.label}>
            <Link
              href={l.href}
              className="text-muted-foreground transition-colors hover:text-gold"
            >
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
