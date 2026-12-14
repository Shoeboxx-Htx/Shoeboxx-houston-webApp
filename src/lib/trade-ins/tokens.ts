import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** A new private offer-link token (only its hash is stored). */
export function newOfferToken(): string {
  return randomBytes(24).toString("base64url");
}

export function hashOfferToken(token: string): string {
  return createHash("sha256").update(`trade:${token}`).digest("hex");
}

/** Shape check before touching the database. */
export function isOfferToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{32}$/.test(token);
}
