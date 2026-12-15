"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Menu, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { Wordmark } from "@/components/brand/wordmark";
import { LaceUnderline } from "@/components/brand/lace";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useShop } from "@/components/shop-provider";

interface NavItem {
  label: string;
  href: string;
  match: (path: string, category: string | null) => boolean;
  /** Gold call-to-action styling (Sell: "we buy anything"). */
  highlight?: boolean;
  /** Longer label in the mobile menu, where there's room. */
  mobileLabel?: string;
}

const NAV: NavItem[] = [
  { label: "Shop", href: "/shop", match: (p, c) => p === "/shop" && !c },
  {
    label: "Sneakers",
    href: "/shop?category=sneakers",
    match: (p, c) => p === "/shop" && c === "sneakers",
  },
  {
    label: "Apparel",
    href: "/shop?category=apparel",
    match: (p, c) => p === "/shop" && c === "apparel",
  },
  { label: "Drops", href: "/drops", match: (p) => p.startsWith("/drops") },
  { label: "Deals", href: "/deals", match: (p) => p.startsWith("/deals") },
  { label: "Back Room", href: "/back-room", match: (p) => p.startsWith("/back-room") },
  {
    label: "Sell",
    mobileLabel: "Sell to us — we buy anything",
    href: "/sell",
    match: (p) => p.startsWith("/sell"),
    highlight: true,
  },
  { label: "About", href: "/about", match: (p) => p.startsWith("/about") },
  { label: "Contact", href: "/contact", match: (p) => p.startsWith("/contact") },
];

export function SiteHeader() {
  const shop = useShop();
  const pathname = usePathname();
  const category = useSearchParams().get("category");
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-border/60 bg-background/80 backdrop-blur-md supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:h-20 sm:px-6 lg:px-8">
        <Link
          href="/"
          aria-label={`${shop.name} home`}
          className="shrink-0 rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          {shop.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- owner-supplied logo on any https host
            <img src={shop.logoUrl} alt={shop.name} className="h-9 w-auto sm:h-11" />
          ) : (
            <Wordmark className="text-2xl sm:text-3xl" />
          )}
        </Link>

        <nav className="hidden items-center gap-5 lg:gap-6 md:flex" aria-label="Primary">
          {NAV.map((item) => {
            const active = item.match(pathname, category);
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "relative py-1 font-display text-sm uppercase tracking-widest transition-colors",
                  active
                    ? "text-foreground"
                    : item.highlight
                      ? "text-gold hover:text-gold-light"
                      : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                {active && <LaceUnderline className="absolute -bottom-0.5 left-0" />}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href={(shop.instagramUrl ?? "/contact")}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden text-xs font-medium uppercase tracking-wider text-muted-foreground transition-colors hover:text-gold sm:inline-flex"
          >
            {(shop.instagramHandle ?? "Instagram")}
          </Link>

          <Link
            href="/account"
            aria-label="Account"
            className="inline-flex size-10 items-center justify-center rounded-md text-foreground transition-colors hover:text-gold"
          >
            <User className="size-5" />
          </Link>

          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className="inline-flex size-10 items-center justify-center rounded-md text-foreground hover:bg-secondary md:hidden"
              aria-label="Open menu"
            >
              <Menu className="size-5" />
            </SheetTrigger>
            <SheetContent side="right" className="w-72 border-border bg-background">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <div className="mt-6 flex flex-col gap-1">
                {NAV.map((item) => {
                  const active = item.match(pathname, category);
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      onClick={() => setOpen(false)}
                      className={cn(
                        "rounded-md px-3 py-3 font-display text-lg uppercase tracking-wide transition-colors",
                        active
                          ? "bg-secondary text-gold"
                          : item.highlight
                            ? "text-gold hover:bg-secondary"
                            : "text-foreground hover:bg-secondary",
                      )}
                    >
                      {item.mobileLabel ?? item.label}
                    </Link>
                  );
                })}
                <Link
                  href={(shop.instagramUrl ?? "/contact")}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 rounded-md px-3 py-3 text-sm uppercase tracking-wider text-muted-foreground"
                >
                  {(shop.instagramHandle ?? "Instagram")}
                </Link>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
