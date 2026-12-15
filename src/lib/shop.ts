/**
 * Shop settings: everything that differs from one shop to the next (name,
 * contact, address, hours, pickup promise, branding, tax rate, paid holds).
 * Stored in the single-row `shop_settings` table (0020) and edited by the
 * owner at /admin/settings. Pure types + helpers — safe on client and server.
 * Server code reads them with getShopSettings() (src/lib/shop-settings.ts);
 * client components use useShop() (src/components/shop-provider.tsx).
 */
import { BRAND, STORE } from "@/lib/constants";

export interface ShopSettings {
  name: string;
  shortName: string;
  tagline: string | null;
  cityLabel: string;
  email: string;
  phone: string;
  instagramUrl: string | null;
  instagramHandle: string | null;
  logoUrl: string | null;
  street1: string;
  street2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  hours: string;
  timezone: string;
  pickupPromise: string;
  pickupHoldDays: number;
  /** e.g. 0.0825 for Houston's 8.25%. */
  salesTaxRate: number;
  holdsEnabled: boolean;
  holdDepositUsd: number;
  holdHours: number;
  /**
   * Automatic personal emails (new in your size, markdown alerts). Off by
   * default: nothing goes out unless the owner turns it on.
   */
  autoEmailsEnabled: boolean;
  /** Minimum days between automatic emails to one person (7-90). */
  emailGapDays: number;
}

/** Used until the settings row exists (or if the database can't be reached). */
export const DEFAULT_SHOP: ShopSettings = {
  name: BRAND.name,
  shortName: BRAND.shortName,
  tagline: null,
  cityLabel: BRAND.city,
  email: BRAND.email,
  phone: STORE.phone,
  instagramUrl: BRAND.instagram,
  instagramHandle: BRAND.instagramHandle,
  logoUrl: null,
  street1: STORE.street1,
  street2: STORE.street2,
  city: STORE.city,
  state: STORE.state,
  zip: STORE.zip,
  country: STORE.country,
  hours: STORE.hours,
  timezone: "America/Chicago",
  pickupPromise: STORE.pickupPromise,
  pickupHoldDays: STORE.pickupHoldDays,
  salesTaxRate: 0.0825,
  holdsEnabled: false,
  holdDepositUsd: 25,
  holdHours: 24,
  autoEmailsEnabled: false,
  emailGapDays: 14,
};

/** True once the store's street address is filled in (pickup copy + rates need it). */
export function shopAddressKnown(s: ShopSettings): boolean {
  return !!s.street1 && !!s.zip;
}

/** One-line store address, or null until it's filled in. */
export function shopAddressLine(s: ShopSettings): string | null {
  if (!shopAddressKnown(s)) return null;
  return [s.street1, s.street2, `${s.city}, ${s.state} ${s.zip}`].filter(Boolean).join(", ");
}

/** Address if known, else "Name, City, ST" — for pickup copy. */
export function shopPickupPlace(s: ShopSettings): string {
  return shopAddressLine(s) ?? `${s.name}, ${s.city}, ${s.state}`;
}

/** Row shape of shop_settings_public (snake_case) -> ShopSettings. */
export function shopFromRow(r: Record<string, unknown> | null | undefined): ShopSettings {
  if (!r) return DEFAULT_SHOP;
  const str = (v: unknown, d: string) => (typeof v === "string" ? v : d);
  const strOrNull = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  const num = (v: unknown, d: number) => {
    const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
    return Number.isFinite(n) ? n : d;
  };
  const D = DEFAULT_SHOP;
  return {
    name: str(r.name, D.name),
    shortName: str(r.short_name, D.shortName),
    tagline: strOrNull(r.tagline),
    cityLabel: str(r.city_label, D.cityLabel),
    email: strOrNull(r.email) ?? D.email,
    phone: str(r.phone, ""),
    instagramUrl: strOrNull(r.instagram_url),
    instagramHandle: strOrNull(r.instagram_handle),
    logoUrl: strOrNull(r.logo_url),
    street1: str(r.street1, ""),
    street2: str(r.street2, ""),
    city: str(r.city, D.city),
    state: str(r.state, D.state),
    zip: str(r.zip, ""),
    country: str(r.country, D.country),
    hours: str(r.hours, ""),
    timezone: str(r.timezone, D.timezone),
    pickupPromise: str(r.pickup_promise, D.pickupPromise),
    pickupHoldDays: num(r.pickup_hold_days, D.pickupHoldDays),
    salesTaxRate: num(r.sales_tax_rate, D.salesTaxRate),
    holdsEnabled: r.holds_enabled === true,
    holdDepositUsd: num(r.hold_deposit_usd, D.holdDepositUsd),
    holdHours: num(r.hold_hours, D.holdHours),
    autoEmailsEnabled: r.auto_emails_enabled === true,
    emailGapDays: num(r.email_gap_days, D.emailGapDays),
  };
}

/** Sales tax on an in-store price, rounded to the cent. */
export function salesTax(priceUsd: number, rate: number): number {
  return Math.round(priceUsd * rate * 100) / 100;
}

/** The store's calendar date (YYYY-MM-DD) for an instant, in its time zone. */
export function shopDate(s: Pick<ShopSettings, "timezone">, at: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: s.timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(at);
  } catch {
    return at.toISOString().slice(0, 10);
  }
}
