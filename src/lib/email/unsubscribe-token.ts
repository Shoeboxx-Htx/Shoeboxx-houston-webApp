import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Pure signing helpers for unsubscribe links (secret passed in, so this is
 * unit-testable). The link carries the email (base64url) plus an HMAC of it,
 * so a link can only unsubscribe the address it was sent to — nobody can
 * forge one to opt someone else out.
 */

export function encodeEmail(email: string): string {
  return Buffer.from(email.trim().toLowerCase(), "utf8").toString("base64url");
}

export function signEmail(email: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(`unsubscribe:${email.trim().toLowerCase()}`)
    .digest("base64url");
}

/** Returns the lower-cased email if the token matches, else null. */
export function verifyUnsubscribeToken(
  encoded: string | undefined | null,
  token: string | undefined | null,
  secret: string,
): string | null {
  if (!encoded || !token || encoded.length > 400 || token.length > 100) return null;
  let email: string;
  try {
    email = Buffer.from(encoded, "base64url").toString("utf8").trim().toLowerCase();
  } catch {
    return null;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;

  const expected = Buffer.from(signEmail(email, secret));
  const given = Buffer.from(token);
  if (expected.length !== given.length) return null;
  return timingSafeEqual(expected, given) ? email : null;
}
