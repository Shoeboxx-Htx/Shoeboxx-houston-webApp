import { describe, it, expect, vi, afterEach } from "vitest";

vi.mock("server-only", () => ({}));
// Ship-from address comes from the owner's Shop settings (0020).
vi.mock("@/lib/shop-settings", async () => {
  const { DEFAULT_SHOP } = await import("@/lib/shop");
  return { getShopSettings: async () => ({ ...DEFAULT_SHOP, street1: "1 Test St", zip: "77002" }) };
});

import { getShippingQuotes, pickPerSpeed, shipToSchema } from "@/lib/shipping-rates";

const to = { name: "Buyer", street1: "1 Main St", street2: "", city: "Austin", state: "TX", zip: "78701" };

function shippoReply(rates: unknown[]) {
  return new Response(JSON.stringify({ rates }), { status: 200, headers: { "content-type": "application/json" } });
}

describe("shipping quotes", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.SHIPPO_API_KEY;
    delete process.env.SHIPPING_FALLBACK_RATES;
  });

  it("keeps the cheapest carrier service per speed, cheapest speed first", async () => {
    process.env.SHIPPO_API_KEY = "shippo_test_x";
    const fetchMock = vi.fn().mockResolvedValue(
      shippoReply([
        { amount: "21.10", currency: "USD", provider: "UPS", servicelevel: { token: "ups_2nd_day_air", name: "2nd Day Air" }, estimated_days: 2 },
        { amount: "18.40", currency: "USD", provider: "USPS", servicelevel: { token: "usps_priority", name: "Priority Mail" }, estimated_days: 2 },
        { amount: "11.95", currency: "USD", provider: "USPS", servicelevel: { token: "usps_ground_advantage", name: "Ground Advantage" }, estimated_days: 5 },
        { amount: "58.00", currency: "USD", provider: "FedEx", servicelevel: { token: "fedex_standard_overnight", name: "Standard Overnight" }, estimated_days: 1 },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await getShippingQuotes({ to, category: "sneakers", orderValueUsd: 100 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.quotes.map((q) => [q.speed, q.token, q.amountUsd])).toEqual([
      ["economy", "usps:usps_ground_advantage", 11.95],
      ["express", "usps:usps_priority", 18.4],
      ["overnight", "fedex:fedex_standard_overnight", 58],
    ]);

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("ShippoToken shippo_test_x");
    expect(body.address_from.zip).toBe("77002");
    expect(body.address_to.zip).toBe("78701");
    expect(body.parcels[0].mass_unit).toBe("lb");
    expect(body.extra).toBeUndefined(); // under the signature threshold
  });

  it("adds signature confirmation at or above the threshold", async () => {
    process.env.SHIPPO_API_KEY = "shippo_test_x";
    const fetchMock = vi.fn().mockResolvedValue(
      shippoReply([{ amount: "20", currency: "USD", provider: "USPS", servicelevel: { token: "usps_priority" }, estimated_days: 3 }]),
    );
    vi.stubGlobal("fetch", fetchMock);
    const res = await getShippingQuotes({ to, category: "sneakers", orderValueUsd: 400 });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).extra).toEqual({ signature_confirmation: "STANDARD" });
    expect(res.ok && res.quotes[0].signature).toBe(true);
  });

  it("without a carrier key, shipping is unavailable unless test rates are allowed", async () => {
    const off = await getShippingQuotes({ to, category: "sneakers", orderValueUsd: 100 });
    expect(off.ok).toBe(false);
    process.env.SHIPPING_FALLBACK_RATES = "true";
    const on = await getShippingQuotes({ to, category: "sneakers", orderValueUsd: 100 });
    expect(on.ok && on.source).toBe("fallback");
  });

  it("reports a carrier error without throwing", async () => {
    process.env.SHIPPO_API_KEY = "shippo_test_x";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("bad", { status: 400 })));
    const res = await getShippingQuotes({ to, category: "sneakers", orderValueUsd: 100 });
    expect(res.ok).toBe(false);
  });

  it("validates the address", () => {
    expect(shipToSchema.safeParse({ ...to, zip: "7870" }).success).toBe(false);
    expect(shipToSchema.safeParse({ ...to, state: "texas" }).success).toBe(false);
    expect(shipToSchema.parse({ ...to, state: "tx" }).state).toBe("TX");
  });

  it("pickPerSpeed ignores more expensive duplicates", () => {
    const base = { carrier: "X", service: "S", days: 3, terms: null, signature: false } as const;
    const out = pickPerSpeed([
      { ...base, token: "a", speed: "standard", amountUsd: 20 },
      { ...base, token: "b", speed: "standard", amountUsd: 15 },
    ]);
    expect(out.map((q) => q.token)).toEqual(["b"]);
  });
});
