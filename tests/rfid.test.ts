import { describe, it, expect } from "vitest";
import { classifyCode, cleanEpc, decodeEpc, encodeOurEpc, extractEpcs, isOurEpc, toGtin14 } from "@/lib/rfid/epc";
import { buildCountReport, type CountUnit } from "@/lib/rfid/count-report";

const SGTIN = "3074257BF7194E4000001A85"; // GS1 example: 0614141 / 812345 / serial 6789

describe("EPC helpers", () => {
  it("cleans what keyboard-mode readers type", () => {
    expect(cleanEpc(" epc: 3074 257b f719 4e40 0000 1a85 ")).toBe(SGTIN);
    expect(cleanEpc("hello")).toBeNull();
    expect(cleanEpc("ABC")).toBeNull();
  });

  it("splits a burst of reads and de-duplicates", () => {
    expect(extractEpcs(`${SGTIN}\r\n${SGTIN.toLowerCase()}\nE2801160600002084D3B1A2C`)).toEqual([
      SGTIN,
      "E2801160600002084D3B1A2C",
    ]);
  });

  it("decodes SGTIN-96 to GTIN + serial", () => {
    const d = decodeEpc(SGTIN);
    expect(d.scheme).toBe("SGTIN-96");
    expect(d.gtin).toBe("80614141123458");
    expect(d.serial).toBe("6789");
    expect(d.uri).toBe("urn:epc:id:sgtin:0614141.812345.6789");
  });

  it("leaves non-GS1 tags undecoded instead of throwing", () => {
    expect(decodeEpc("E2801160600002084D3B1A2C")).toMatchObject({ scheme: null, gtin: null });
  });

  it("issues our own GID-96 EPCs that round-trip", () => {
    const epc = encodeOurEpc(1000);
    expect(epc).toMatch(/^35[0-9A-F]{22}$/);
    expect(decodeEpc(epc)).toMatchObject({ scheme: "GID-96", serial: "1000" });
    expect(isOurEpc(epc)).toBe(true);
    expect(isOurEpc(SGTIN)).toBe(false);
    expect(encodeOurEpc(1001)).not.toBe(epc);
  });

  it("tells tags, barcodes and text apart", () => {
    expect(classifyCode(SGTIN)).toBe("epc");
    expect(classifyCode("194956623250")).toBe("gtin");
    expect(classifyCode("jordan 4")).toBe("text");
    expect(toGtin14("194956623250")).toBe("00194956623250");
  });
});

describe("count report", () => {
  const unit = (id: string, status: CountUnit["status"] = "available"): CountUnit => ({
    id,
    product_id: "p",
    size: "10",
    status,
    title: "Jordan 4",
    asking_price: 300,
  });

  it("sorts every pair and tag into the right bucket", () => {
    const r = buildCountReport({
      expectedUnits: [unit("found"), unit("found2", "reserved"), unit("missing"), unit("untagged")],
      otherUnits: [unit("sold", "sold")],
      tags: [
        { epc: "AAAA0001", unit_id: "found", status: "active" },
        { epc: "AAAA0002", unit_id: "found", status: "active" }, // second tag, unread
        { epc: "AAAA0003", unit_id: "found2", status: "active" },
        { epc: "AAAA0004", unit_id: "missing", status: "active", last_seen_at: "2026-12-01T00:00:00Z" },
        { epc: "AAAA0005", unit_id: "untagged", status: "retired" },
        { epc: "AAAA0006", unit_id: "sold", status: "active" },
      ],
      reads: [
        { epc: "aaaa0001", reads: 5 },
        { epc: "AAAA0003", reads: 1 },
        { epc: "AAAA0006", reads: 2 },
        { epc: SGTIN, reads: 3 },
      ],
      gtinProducts: new Map([["80614141123458", "prod-x"]]),
    });
    expect(r.expected).toBe(4);
    expect(r.found.map((u) => u.id).sort()).toEqual(["found", "found2"]);
    expect(r.missing.map((u) => u.id)).toEqual(["missing"]);
    expect(r.missing[0].lastSeenAt).toBe("2026-12-01T00:00:00Z");
    expect(r.untagged.map((u) => u.id)).toEqual(["untagged"]);
    expect(r.unexpected.map((u) => u.id)).toEqual(["sold"]);
    expect(r.unknown).toHaveLength(1);
    expect(r.unknown[0]).toMatchObject({ gtin: "80614141123458", likelyProductId: "prod-x", reads: 3 });
    expect(r.coverage).toBeCloseTo(2 / 3);
    expect(r.totalReads).toBe(11);
  });
});
