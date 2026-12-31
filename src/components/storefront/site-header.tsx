"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChevronRight, Menu, Search, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/brand/wordmark";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useShop, useStoreFeatures } from "@/components/shop-provider";
import { DISCOVER } from "@/lib/discover";

interface NavItem {
  label: string;
  href: string;
  /** Only linked while there is something on the page. */
  feature?: "drops" | "deals";
  match: (path: string, category: string | null, params: URLSearchParams) => boolean;
}

/** Few, plain words. About/Contact live in the footer and the phone menu. */
const NAV: NavItem[] = [
  {
    label: "New",
    href: "/shop?sort=newest",
    // Only when they came for new stuff, not on every filtered shop page.
    match: (p, c, sp) => p === "/shop" && !c && (sp.get("sort") === "newest" || sp.get("new") === "1"),
  },
  {
    label: "Sneakers",
    href: "/shop?category=sneakers",
    match: (p, c) => p === "/shop" && c === "sneakers",
  },
  {
    label: "Apparel",
    href: "/shop?category=apparel",
    match: (p, c) => p === "/shop" && (c === "apparel" || c === "accessories"),
  },
  { label: "Drops", href: "/drops", feature: "drops", match: (p) => p.startsWith("/drops") },
  { label: "Deals", href: "/deals", feature: "deals", match: (p) => p.startsWith("/deals") },
  { label: DISCOVER.name, href: DISCOVER.href, match: (p) => p.startsWith(DISCOVER.href) },
  { label: "Sell to us", href: "/sell", match: (p) => p.startsWith("/sell") },
];

const MORE: { label: string; href: string }[] = [
  { label: "About", href: "/about" },
  { label: "Contact", href: "/contact" },
  { label: "Account", href: "/account" },
];

export function SiteHeader() {
  const shop = useShop();
  const features = useStoreFeatures();
  const nav = NAV.filter((i) => !i.feature || features[i.feature]);
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const category = params.get("category");
  const [open, setOpen] = useState(false);

  const search = (form: HTMLFormElement) => {
    const q = String(new FormData(form).get("q") ?? "").trim();
    router.push(q ? `/shop?q=${encodeURIComponent(q)}` : "/shop");
    setOpen(false);
  };

  return (
    <header className="sticky top-0 z-50 border-b border-border bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto grid h-16 max-w-[1440px] grid-cols-[auto_1fr_auto] items-center gap-4 px-4 sm:px-6 lg:px-10">
        <Link
          href="/"
          aria-label={`${shop.name} home`}
          className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          {shop.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo on any https host
            <img src={shop.logoUrl} alt={shop.name} className="h-9 w-auto max-w-40 object-contain object-left sm:max-w-56" />
          ) : (
            <Wordmark className="text-2xl" />
          )}
        </Link>

        <nav className="hidden items-center justify-center gap-1 lg:flex" aria-label="Primary">
          {nav.map((item) => {
            const active = item.match(pathname, category, params);
            return (
              <Link
                key={item.label}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative px-3 py-5 text-[15px] font-medium text-foreground/85 transition-colors hover:text-foreground",
                  "after:absolute after:inset-x-3 after:bottom-3 after:h-0.5 after:origin-left after:scale-x-0 after:bg-foreground after:transition-transform hover:after:scale-x-100",
                  active && "text-foreground after:scale-x-100",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="col-start-3 flex items-center justify-end gap-1">
          <form
            role="search"
            action="/shop"
            onSubmit={(e) => {
              e.preventDefault();
              search(e.currentTarget);
            }}
            className="relative hidden sm:block"
          >
            <label htmlFor="site-q" className="sr-only">
              Search
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              id="site-q"
              name="q"
              type="search"
              maxLength={80}
              defaultValue={pathname === "/shop" ? (params.get("q") ?? "") : ""}
              key={pathname === "/shop" ? params.get("q") : "x"}
              placeholder="Search"
              className="h-10 w-40 rounded-full bg-secondary pl-9 pr-4 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 xl:w-48"
            />
          </form>

          <Link
            href="/account"
            aria-label="Account"
            className="inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary"
          >
            <User className="size-5" />
          </Link>

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className="inline-flex size-10 items-center justify-center rounded-full text-foreground hover:bg-secondary lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="right" className="w-[min(22rem,88vw)] border-border bg-background">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <div className="mt-12 flex flex-col px-5">
                <form
                  role="search"
                  action="/shop"
                  onSubmit={(e) => {
                    e.preventDefault();
                    search(e.currentTarget);
                  }}
                  className="relative mb-6"
                >
                  <label htmlFor="menu-q" className="sr-only">
                    Search
                  </label>
                  <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    id="menu-q"
                    name="q"
                    type="search"
                    maxLength={80}
                    placeholder="Search"
                    className="h-11 w-full rounded-full bg-secondary pl-10 pr-4 text-foreground placeholder:text-muted-foreground focus-visible:outline-none"
                  />
                </form>
                {nav.map((item) => (
                  <Link
                    key={item.label}
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className="flex items-center justify-between py-3 text-2xl font-medium text-foreground"
                  >
                    {item.label}
                    <ChevronRight className="size-5 text-muted-foreground" aria-hidden />
                  </Link>
                ))}
                <div className="mt-6 flex flex-col gap-1 border-t border-border pt-6">
                  {MORE.map((item) => (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className="py-2 text-base font-medium text-muted-foreground hover:text-foreground"
                    >
                      {item.label}
                    </Link>
                  ))}
                  <Link
                    href={shop.instagramUrl ?? "/contact"}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2 text-base font-medium text-muted-foreground hover:text-foreground"
                  >
                    {shop.instagramHandle ?? "Instagram"}
                  </Link>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
