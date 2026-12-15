import { DISCOVER } from "@/lib/discover";

/**
 * Storefront pages staff can point a button or a social link at, so nobody
 * has to type an address. Paths only (always this site).
 */
export const SITE_PAGES: { label: string; path: string }[] = [
  { label: "Home page", path: "/" },
  { label: "Shop all", path: "/shop" },
  { label: "Newest arrivals", path: "/shop?sort=newest" },
  { label: "Sneakers", path: "/shop?category=sneakers" },
  { label: "Apparel", path: "/shop?category=apparel" },
  { label: "Accessories", path: "/shop?category=accessories" },
  { label: "Brand new (DS)", path: "/shop?condition=ds" },
  { label: "Below retail", path: "/shop?deal=below-retail" },
  { label: "Deals", path: "/deals" },
  { label: "Upcoming drops", path: "/drops" },
  { label: DISCOVER.name, path: DISCOVER.href },
  { label: "Sell or trade to us", path: "/sell" },
  { label: "About", path: "/about" },
  { label: "Contact", path: "/contact" },
];
