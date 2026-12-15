/**
 * EPC helpers shared by the reader page (browser) and server actions.
 *
 * UHF RAIN RFID tags carry an EPC: a hex string, usually 96 bits (24 hex
 * chars). Brand tags on boxes and hang tags are almost always SGTIN-96 =
 * GTIN (the UPC/EAN on the box, which says product + size) + a serial unique
 * to that one item. We decode with epc-tds so it doesn't matter how the reader
 * is configured.
 *
 * Our own labels (used pairs with no tag) use GID-96: a manager number we pick
 * (RFID_GID_MANAGER), class 1, and a serial from the database sequence.
 */
import TDS from "epc-tds";

export type CodeKind = "epc" | "gtin" | "text";

/** Readers in keyboard mode may add prefixes, spaces or a TID after the EPC. */
export function cleanEpc(raw: string): string | null {
  let s = raw.trim().toUpperCase();
  s = s.replace(/^(EPC|TAG|ID)\s*[:=]\s*/, "");
  s = s.replace(/[\s:-]/g, "");
  if (!/^[0-9A-F]+$/.test(s)) return null;
  if (s.length < 8 || s.length > 64 || s.length % 4 !== 0) return null;
  return s;
}

/**
 * Split whatever a reader typed (one per line, or separated by spaces,
 * commas or semicolons) into clean EPCs, de-duplicated, in order.
 */
export function extractEpcs(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of text.split(/[\r\n\t,; ]+/)) {
    const e = part ? cleanEpc(part) : null;
    if (e && !seen.has(e)) {
      seen.add(e);
      out.push(e);
    }
  }
  return out;
}

/** What did the scanner give us? EPC hex, a barcode number, or something else. */
export function classifyCode(raw: string): CodeKind {
  const s = raw.trim();
  if (/^\d{8}$|^\d{12,14}$/.test(s)) return "gtin";
  // Barcodes stop at 14 digits; 16+ hex characters is a tag.
  const e = cleanEpc(s);
  if (e && e.length >= 16) return "epc";
  return "text";
}

/** Pad a UPC-A / EAN-13 / GTIN-8 to GTIN-14. Null unless digits 8–14. */
export function toGtin14(raw: string): string | null {
  const d = raw.trim();
  if (!/^\d{8}$|^\d{12,14}$/.test(d)) return null;
  return d.padStart(14, "0");
}

export interface DecodedEpc {
  epc: string;
  /** "SGTIN-96", "GID-96", ... null when it isn't a GS1 EPC (blank / custom tag). */
  scheme: string | null;
  /** GTIN-14 for SGTIN tags. */
  gtin: string | null;
  serial: string | null;
  /** Pure-identity URI, e.g. urn:epc:id:sgtin:0614141.812345.6789 */
  uri: string | null;
}

export function decodeEpc(hex: string): DecodedEpc {
  const epc = cleanEpc(hex) ?? hex.toUpperCase();
  try {
    const v = TDS.valueOf(epc);
    const scheme = String(v.getType());
    let gtin: string | null = null;
    let serial: string | null = null;
    if (v instanceof TDS.Sgtin96 || v instanceof TDS.Sgtin198) {
      gtin = toGtin14(v.getGtin());
      serial = String(v.getSerial());
    } else if (v instanceof TDS.Gid96) {
      serial = String(v.getSerial());
    }
    return { epc, scheme, gtin, serial, uri: v.toIdURI() };
  } catch {
    return { epc, scheme: null, gtin: null, serial: null, uri: null };
  }
}

/** Our own label EPC (GID-96). Manager defaults to a fixed private number. */
export function encodeOurEpc(serial: number, manager: number = DEFAULT_GID_MANAGER): string {
  return new TDS.Gid96().setManager(manager).setClass(1).setSerial(serial).toHexString().toUpperCase();
}

/**
 * Default GID manager number for our own labels. GID managers are normally
 * assigned by GS1; inside one store any fixed number works as long as it
 * doesn't collide with tags already on stock (brand tags are SGTIN, not GID).
 * Override with RFID_GID_MANAGER if you ever get an assigned one.
 */
export const DEFAULT_GID_MANAGER = 95_141_726;

/** Is this one of our own labels? */
export function isOurEpc(hex: string, manager: number = DEFAULT_GID_MANAGER): boolean {
  try {
    const v = TDS.valueOf(hex);
    return v instanceof TDS.Gid96 && v.getManager() === manager;
  } catch {
    return false;
  }
}
