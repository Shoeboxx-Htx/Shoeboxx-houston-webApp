/**
 * Barcode helpers (pure — safe on client and server).
 *
 * Box labels carry a UPC-A (12 digits) or EAN-13; some carry a GTIN-14. All
 * are the same number family, so we store GTIN-14 (left-padded with zeros)
 * in product_gtins and compare on that.
 */

/** GS1 check digit for the digits before it. */
function gs1CheckDigit(body: string): number {
  let sum = 0;
  // Weights 3,1,3,1… from the right of the body.
  for (let i = 0; i < body.length; i++) {
    const d = body.charCodeAt(body.length - 1 - i) - 48;
    sum += d * (i % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

/**
 * A scanned/typed UPC-A, UPC-E is NOT supported (rare on shoe boxes), EAN-8,
 * EAN-13 or GTIN-14 -> GTIN-14, or null if it isn't a valid GTIN.
 */
export function normalizeGtin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/[\s-]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  if (![8, 12, 13, 14].includes(digits.length)) return null;
  const body = digits.slice(0, -1);
  const check = Number(digits.slice(-1));
  if (gs1CheckDigit(body) !== check) return null;
  return digits.padStart(14, "0");
}

/** GTIN-14 -> the shortest usual form (UPC-A 12 / EAN-13) for display. */
export function displayGtin(gtin14: string): string {
  if (gtin14.startsWith("00") && gtin14.length === 14) return gtin14.slice(2); // UPC-A
  if (gtin14.startsWith("0")) return gtin14.slice(1); // EAN-13
  return gtin14;
}

export type ScanKind = "unit_url" | "unit_id" | "label_code" | "pickup" | "gtin" | "epc" | "unknown";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LABEL = /^SBX-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;

/** What a scanned string looks like (before any database lookup). */
export function classifyScan(raw: string): { kind: ScanKind; value: string } {
  const s = raw.trim();
  // Our own QR codes are URLs: /u/{unitId} (unit labels), /pickup/{token}.
  const url = s.match(/^https?:\/\/[^/]+\/(u|pickup)\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/i);
  if (url) {
    const [, path, value] = url;
    if (path.toLowerCase() === "u") return { kind: "unit_url", value };
    return { kind: "pickup", value };
  }
  if (UUID.test(s)) return { kind: "unit_id", value: s.toLowerCase() };
  const upper = s.toUpperCase();
  if (LABEL.test(upper)) return { kind: "label_code", value: upper };
  // Typed without the prefix: 6 label characters.
  if (/^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/.test(upper) && !/^\d+$/.test(upper)) {
    return { kind: "label_code", value: `SBX-${upper}` };
  }
  if (/^[0-9A-F]{24}$/i.test(s) && !/^\d+$/.test(s)) return { kind: "epc", value: s.toUpperCase() };
  const gtin = normalizeGtin(s);
  if (gtin) return { kind: "gtin", value: gtin };
  if (/^[A-Za-z0-9_-]{32,80}$/.test(s)) return { kind: "pickup", value: s };
  return { kind: "unknown", value: s };
}
