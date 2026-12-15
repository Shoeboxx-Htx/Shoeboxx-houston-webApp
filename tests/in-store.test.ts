import { describe, it, expect, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { classifyScan, displayGtin, normalizeGtin } from "@/lib/scan/gtin";
import { DEFAULT_SHOP, salesTax, shopAddressLine, shopDate, shopFromRow } from "@/lib/shop";
import { zonedDayRange } from "@/lib/daily-check";

describe("barcodes", () => {
  it("normalizes UPC-A / EAN-13 / EAN-8 / GTIN-14 to GTIN-14 and checks the check digit", () => {
    expect(normalizeGtin("196153912345")).toBeNull(); // bad check digit
    expect(normalizeGtin("036000291452")).toBe("00036000291452"); // UPC-A
    expect(normalizeGtin("4006381333931")).toBe("04006381333931"); // EAN-13
    expect(normalizeGtin("96385074")).toBe("00000096385074"); // EAN-8
    expect(normalizeGtin("00036000291452")).toBe("00036000291452");
    expect(normalizeGtin("0360-0029 1452")).toBe("00036000291452");
    expect(normalizeGtin("abc")).toBeNull();
    expect(displayGtin("00036000291452")).toBe("036000291452");
  });

  it("classifies what a scanner produces", () => {
    const id = "3f2b6c1e-9a7d-4f7e-8b1a-2c3d4e5f6a7b";
    expect(classifyScan(`https://shop.example/u/${id}`)).toEqual({ kind: "unit_url", value: id });
    expect(classifyScan(id)).toEqual({ kind: "unit_id", value: id });
    expect(classifyScan("sbx-7k3f9q")).toEqual({ kind: "label_code", value: "SBX-7K3F9Q" });
    expect(classifyScan("7K3F9Q")).toEqual({ kind: "label_code", value: "SBX-7K3F9Q" });
    expect(classifyScan("036000291452")).toEqual({ kind: "gtin", value: "00036000291452" });
    expect(classifyScan("3034257BF7194E4000000001")).toEqual({ kind: "epc", value: "3034257BF7194E4000000001" });
    const token = "a".repeat(32);
    expect(classifyScan(`https://shop.example/pickup/${token}`)).toEqual({ kind: "pickup", value: token });
    expect(classifyScan("hello")).toEqual({ kind: "unknown", value: "hello" });
  });
});

describe("shop settings", () => {
  it("falls back to defaults and maps the row", () => {
    expect(shopFromRow(null)).toEqual(DEFAULT_SHOP);
    const s = shopFromRow({
      name: "Kicks Co",
      short_name: "Kicks",
      street1: "1 Main St",
      zip: "77002",
      city: "Houston",
      state: "TX",
      sales_tax_rate: "0.0825",
      holds_enabled: true,
      hold_deposit_usd: "40",
    });
    expect(s.name).toBe("Kicks Co");
    expect(s.salesTaxRate).toBe(0.0825);
    expect(s.holdsEnabled).toBe(true);
    expect(s.holdDepositUsd).toBe(40);
    expect(shopAddressLine(s)).toBe("1 Main St, Houston, TX 77002");
  });

  it("computes sales tax to the cent", () => {
    expect(salesTax(250, 0.0825)).toBe(20.63);
    expect(salesTax(0, 0.0825)).toBe(0);
  });

  it("uses the store's calendar day", () => {
    // 03:00 UTC on Jan 2 is still Jan 1 in Houston.
    expect(shopDate({ timezone: "America/Chicago" }, new Date("2026-01-02T03:00:00Z"))).toBe("2026-01-01");
  });
});

describe("daily check day range", () => {
  it("covers a full local day (CST, UTC-6)", () => {
    const { start, end } = zonedDayRange("2026-12-14", "America/Chicago");
    expect(start.toISOString()).toBe("2026-12-14T06:00:00.000Z");
    expect(end.toISOString()).toBe("2026-12-15T06:00:00.000Z");
  });
  it("handles the DST change day (23 hours)", () => {
    const { start, end } = zonedDayRange("2026-03-08", "America/Chicago");
    expect(start.toISOString()).toBe("2026-03-08T06:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-09T05:00:00.000Z");
  });
});
