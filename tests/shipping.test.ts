/** Pure-logic tests for src/lib/shipping.ts (no database needed). */
import { describe, it, expect } from "vitest";
import { addressText, formatPhone, parseShipping, trackingUrl } from "@/lib/shipping";

describe("parseShipping", () => {
  it("reads Stripe shipping_details", () => {
    const addr = parseShipping({
      name: "Jordan Smith",
      address: {
        line1: "123 Main St",
        line2: "Apt 4",
        city: "Houston",
        state: "TX",
        postal_code: "77002",
        country: "US",
      },
    });
    expect(addr).toEqual({
      name: "Jordan Smith",
      lines: ["123 Main St", "Apt 4", "Houston, TX 77002"],
    });
    expect(addressText(addr!)).toBe("Jordan Smith\n123 Main St\nApt 4\nHouston, TX 77002");
  });

  it("skips empty line2 and shows non-US country", () => {
    const addr = parseShipping({
      name: "A",
      address: { line1: "1 Rd", line2: "", city: "Toronto", state: "ON", postal_code: "M5V", country: "CA" },
    });
    expect(addr?.lines).toEqual(["1 Rd", "Toronto, ON M5V", "CA"]);
  });

  it("returns null for junk", () => {
    expect(parseShipping(null)).toBeNull();
    expect(parseShipping("x")).toBeNull();
    expect(parseShipping({})).toBeNull();
  });
});

describe("formatPhone", () => {
  it("formats US numbers and leaves others alone", () => {
    expect(formatPhone("+17135550142")).toBe("(713) 555-0142");
    expect(formatPhone("713-555-0142")).toBe("(713) 555-0142");
    expect(formatPhone("+44 20 7946 0958")).toBe("+44 20 7946 0958");
  });
});

describe("trackingUrl", () => {
  it("builds carrier links and encodes the number", () => {
    expect(trackingUrl("usps", " 9400 111 ")).toBe(
      "https://tools.usps.com/go/TrackConfirmAction?tLabels=9400%20111",
    );
    expect(trackingUrl("ups", "1Z999")).toContain("ups.com/track?tracknum=1Z999");
    expect(trackingUrl("fedex", "123")).toContain("fedex.com");
  });

  it("returns null for other/empty", () => {
    expect(trackingUrl("other", "123")).toBeNull();
    expect(trackingUrl("usps", "")).toBeNull();
    expect(trackingUrl(null, null)).toBeNull();
  });
});
