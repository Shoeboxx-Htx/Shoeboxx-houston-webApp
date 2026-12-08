/** Unsubscribe link signing (src/lib/email/unsubscribe-token.ts). No DB needed. */
import { describe, it, expect } from "vitest";
import { encodeEmail, signEmail, verifyUnsubscribeToken } from "@/lib/email/unsubscribe-token";

const SECRET = "test-secret";

describe("unsubscribe tokens", () => {
  it("round-trips a valid link (case-insensitive email)", () => {
    const e = encodeEmail("Jordan@Example.com");
    const t = signEmail("jordan@example.com", SECRET);
    expect(verifyUnsubscribeToken(e, t, SECRET)).toBe("jordan@example.com");
  });

  it("rejects a token signed for a different email", () => {
    const e = encodeEmail("victim@example.com");
    const t = signEmail("attacker@example.com", SECRET);
    expect(verifyUnsubscribeToken(e, t, SECRET)).toBeNull();
  });

  it("rejects a token made with another secret", () => {
    const e = encodeEmail("a@example.com");
    expect(verifyUnsubscribeToken(e, signEmail("a@example.com", "other"), SECRET)).toBeNull();
  });

  it("rejects missing, tampered, or junk input", () => {
    const e = encodeEmail("a@example.com");
    const t = signEmail("a@example.com", SECRET);
    expect(verifyUnsubscribeToken(null, t, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(e, null, SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(e, t.slice(0, -1) + (t.endsWith("A") ? "B" : "A"), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(encodeEmail("not-an-email"), signEmail("not-an-email", SECRET), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken("x".repeat(500), t, SECRET)).toBeNull();
  });
});
