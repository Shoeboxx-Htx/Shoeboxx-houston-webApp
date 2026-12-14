import { describe, expect, it } from "vitest";
import { cleanSizeList, normalizeSize, sizesMatch } from "@/lib/sizes";
import { formatPhone, normalizePhone } from "@/lib/customers/phone";
import { packSigned, unpackSigned } from "@/lib/customers/signing";

describe("normalizeSize", () => {
  it("canonicalizes shoe sizes typed different ways", () => {
    expect(normalizeSize("10.5")).toBe("10.5");
    expect(normalizeSize("M 10.5")).toBe("10.5");
    expect(normalizeSize("US10.5")).toBe("10.5");
    expect(normalizeSize("10 1/2")).toBe("10.5");
    expect(normalizeSize("10.50")).toBe("10.5");
    expect(normalizeSize(" 9 ")).toBe("9");
    expect(normalizeSize("9.0")).toBe("9");
  });
  it("keeps women's sizes apart from men's", () => {
    expect(normalizeSize("W 8")).toBe("W 8");
    expect(normalizeSize("Wmns 8")).toBe("W 8");
    expect(sizesMatch("W 8", "8")).toBe(false);
  });
  it("normalizes apparel", () => {
    expect(normalizeSize("xl")).toBe("XL");
    expect(normalizeSize("2XL")).toBe("XXL");
  });
  it("never matches empty sizes", () => {
    expect(sizesMatch("", "")).toBe(false);
    expect(sizesMatch(null, "10")).toBe(false);
  });
  it("cleans and caps saved size lists", () => {
    expect(cleanSizeList(["10", "M 10", "10.5", "", "11", "12", "13", "14", "15"])).toEqual([
      "10", "10.5", "11", "12", "13", "14",
    ]);
  });
});

describe("normalizePhone", () => {
  it("turns US numbers into E.164", () => {
    expect(normalizePhone("(713) 555-0100")).toBe("+17135550100");
    expect(normalizePhone("713.555.0100")).toBe("+17135550100");
    expect(normalizePhone("1 713 555 0100")).toBe("+17135550100");
    expect(normalizePhone("+44 20 7946 0958")).toBe("+442079460958");
  });
  it("rejects junk", () => {
    expect(normalizePhone("555-0100")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("(013) 555-0100")).toBeNull();
  });
  it("formats US numbers for display", () => {
    expect(formatPhone("+17135550100")).toBe("(713) 555-0100");
  });
});

describe("signed values", () => {
  it("round-trips and rejects tampering", () => {
    const packed = packSigned("cid", "abc", "s3cret");
    expect(unpackSigned("cid", packed, "s3cret")).toBe("abc");
    expect(unpackSigned("cid", packed, "other")).toBeNull();
    expect(unpackSigned("hunt", packed, "s3cret")).toBeNull();
    expect(unpackSigned("cid", packed.replace("abc", "abd"), "s3cret")).toBeNull();
    expect(unpackSigned("cid", "nodot", "s3cret")).toBeNull();
  });
});
