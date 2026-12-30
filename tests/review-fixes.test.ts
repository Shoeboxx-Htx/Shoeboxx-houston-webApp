import { afterEach, describe, expect, it, vi } from "vitest";
import { isTermsUrlError } from "@/lib/checkout-options";
import { ADMIN_SECTIONS, ALL_ADMIN_PAGES, DEFAULT_HIDDEN_PAGES, visibleSections } from "@/lib/admin-nav";
import { getPostalAddress } from "@/lib/email/unsubscribe";
import { pairName, pairTitle } from "@/lib/product-name";
import { safeReturnPath } from "@/lib/safe-path";
import { keyMode, missingEvents, senderDomain, WEBHOOK_EVENTS } from "@/lib/setup-check-rules";
import { DEFAULT_SHOP } from "@/lib/shop";
import { calendarDate, shopTime } from "@/lib/shop-time";
import { readFileSync } from "node:fs";

vi.mock("server-only", () => ({}));

describe("pair names", () => {
  it("never says the brand twice", () => {
    expect(pairName({ brand: "Jordan", model: "Air Jordan 4" })).toBe("Air Jordan 4");
    expect(pairName({ brand: "Nike", model: "Dunk Low" })).toBe("Nike Dunk Low");
    expect(pairTitle({ brand: "Nike", model: "Dunk Low", colorway: "Panda" })).toBe('Nike Dunk Low "Panda"');
  });
});

describe("return path after backing out of checkout", () => {
  it("only goes to store pages on this site", () => {
    expect(safeReturnPath("/product/air-jordan-4")).toBe("/product/air-jordan-4");
    for (const bad of [null, "//evil.com", "https://evil.com", "/product//evil.com", "/\\evil.com", "/admin"]) {
      expect(safeReturnPath(bad)).toBe("/shop");
    }
  });
});

describe("Stripe without a Terms URL", () => {
  it("is recognised, other errors aren't", () => {
    expect(isTermsUrlError({ param: "consent_collection[terms_of_service]", message: "x" })).toBe(true);
    expect(isTermsUrlError({ message: "No such coupon" })).toBe(false);
  });
});

describe("dates", () => {
  it("use the shop's time zone, not the server's", () => {
    expect(shopTime("2026-12-31T03:30:00Z", "America/Chicago", "dateTime")).toBe("Dec 30, 9:30 PM");
    expect(shopTime(null, "America/Chicago")).toBe("");
  });
  it("never shift a release date by a day", () => {
    expect(calendarDate("2026-12-31")).toBe("Dec 31, 2026");
  });
});

describe("admin menu", () => {
  const ids = visibleSections("owner", {}, DEFAULT_HIDDEN_PAGES).flatMap((s) => s.pages.map((p) => p.id));
  it("starts short, with QR labels and scanning on and RFID off", () => {
    expect(ids).toEqual(["home", "scan", "orders", "products", "add", "labels", "inbox", "customers", "home-page", "analytics", "team", "settings"]);
  });
  it("can bring everything back", () => {
    const all = visibleSections("owner", {}, []).flatMap((s) => s.pages);
    expect(all).toHaveLength(ALL_ADMIN_PAGES.length);
    expect(ADMIN_SECTIONS.length).toBeGreaterThan(0);
  });
});

describe("postal address in marketing emails", () => {
  const before = process.env.SHOP_POSTAL_ADDRESS;
  afterEach(() => {
    if (before === undefined) delete process.env.SHOP_POSTAL_ADDRESS;
    else process.env.SHOP_POSTAL_ADDRESS = before;
  });
  it("comes from Settings unless overridden", () => {
    delete process.env.SHOP_POSTAL_ADDRESS;
    const shop = { ...DEFAULT_SHOP, street1: "1 Main St", city: "Houston", state: "TX", zip: "77001" };
    expect(getPostalAddress(shop)).toBe("1 Main St, Houston, TX 77001");
    expect(getPostalAddress({ ...shop, zip: "" })).toBeNull();
    process.env.SHOP_POSTAL_ADDRESS = "PO Box 1";
    expect(getPostalAddress(shop)).toBe("PO Box 1");
  });
});

describe("setup check rules", () => {
  it("lists exactly the events the webhook handles", () => {
    const src = readFileSync("src/app/api/webhooks/stripe/route.ts", "utf8");
    const handled = [...src.matchAll(/case "((?:checkout|charge)\.[a-z_.]+)"/g)].map((m) => m[1]);
    expect([...WEBHOOK_EVENTS].sort()).toEqual([...new Set(handled)].sort());
    expect(missingEvents(["*"])).toEqual([]);
    expect(missingEvents(["checkout.session.completed"])).toHaveLength(WEBHOOK_EVENTS.length - 1);
  });
  it("reads the key mode and the sender's domain", () => {
    expect(keyMode("sk_test_1")).toBe("test");
    expect(keyMode("rk_live_1")).toBe("live");
    expect(keyMode(" ")).toBeNull();
    expect(senderDomain("Shoeboxx <orders@Shop.com>")).toBe("shop.com");
    expect(senderDomain("nope")).toBeNull();
  });
});
