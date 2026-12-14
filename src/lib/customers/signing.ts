import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure HMAC helpers (secret passed in, so they're unit-testable). Used for the
 * "remembered shopper" cookie and for Hunt List links in emails.
 */
export function signValue(purpose: string, value: string, secret: string): string {
  return createHmac("sha256", secret).update(`${purpose}:${value}`).digest("base64url");
}

/** "<value>.<sig>" */
export function packSigned(purpose: string, value: string, secret: string): string {
  return `${value}.${signValue(purpose, value, secret)}`;
}

/** Returns the value if the signature matches, else null. */
export function unpackSigned(
  purpose: string,
  packed: string | null | undefined,
  secret: string,
): string | null {
  if (!packed || packed.length > 300) return null;
  const i = packed.lastIndexOf(".");
  if (i <= 0) return null;
  const value = packed.slice(0, i);
  return verifySigned(purpose, value, packed.slice(i + 1), secret) ? value : null;
}

export function verifySigned(
  purpose: string,
  value: string,
  sig: string | null | undefined,
  secret: string,
): boolean {
  if (!sig || sig.length > 100) return false;
  const expected = Buffer.from(signValue(purpose, value, secret));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
