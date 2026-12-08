/**
 * Shipping helpers shared by the admin Orders page, the customer account page,
 * and the shipping email. Pure functions — safe on client and server.
 */

export const CARRIERS = ["usps", "ups", "fedex", "dhl", "other"] as const;
export type Carrier = (typeof CARRIERS)[number];

export const CARRIER_LABELS: Record<Carrier, string> = {
  usps: "USPS",
  ups: "UPS",
  fedex: "FedEx",
  dhl: "DHL",
  other: "Other",
};

export function carrierLabel(c: string | null): string {
  return c && c in CARRIER_LABELS ? CARRIER_LABELS[c as Carrier] : (c ?? "");
}

/** Public tracking page for a carrier + number, or null if unknown/empty. */
export function trackingUrl(carrier: string | null, tracking: string | null): string | null {
  const t = tracking?.trim();
  if (!t) return null;
  const n = encodeURIComponent(t);
  switch (carrier) {
    case "usps":
      return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`;
    case "ups":
      return `https://www.ups.com/track?tracknum=${n}`;
    case "fedex":
      return `https://www.fedex.com/fedextrack/?trknbr=${n}`;
    case "dhl":
      return `https://www.dhl.com/us-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}`;
    default:
      return null;
  }
}

export interface ShippingAddress {
  name: string | null;
  lines: string[];
}

/**
 * Read the shipping jsonb stored by the webhook: Stripe's shipping_details
 * ({ name, address }) or, as a fallback, customer_details (same keys). Parsed
 * defensively — returns null if there's no usable address.
 */
export function parseShipping(raw: unknown): ShippingAddress | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { name?: unknown; address?: unknown };
  const a = (obj.address ?? null) as Record<string, unknown> | null;
  const s = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const name = s(obj.name);
  if (!a) return name ? { name, lines: [] } : null;

  const cityLine = [s(a.city), [s(a.state), s(a.postal_code)].filter(Boolean).join(" ")]
    .filter(Boolean)
    .join(", ");
  const country = s(a.country);
  const lines = [s(a.line1), s(a.line2), cityLine || null, country && country !== "US" ? country : null]
    .filter((l): l is string => !!l);
  return lines.length || name ? { name, lines } : null;
}

/** "+17135550142" -> "(713) 555-0142" for US numbers; anything else as-is. */
export function formatPhone(p: string): string {
  const d = p.replace(/\D/g, "");
  const us = d.length === 11 && d.startsWith("1") ? d.slice(1) : d.length === 10 ? d : null;
  return us ? `(${us.slice(0, 3)}) ${us.slice(3, 6)}-${us.slice(6)}` : p;
}

/** Plain-text label block (name + address lines) for copy/paste. */
export function addressText(addr: ShippingAddress): string {
  return [addr.name, ...addr.lines].filter(Boolean).join("\n");
}
