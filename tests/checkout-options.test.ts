import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () =>
    new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1", "user-agent": "TestBrowser/1.0" }),
}));

import { protectedCheckoutParams } from "@/lib/checkout-options";
import { THREE_DS_THRESHOLD_USD } from "@/lib/constants";

describe("protectedCheckoutParams (fraud & dispute protection)", () => {
  beforeEach(() => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://shop.example";
    delete process.env.STRIPE_AUTOMATIC_TAX;
    delete process.env.STRIPE_REQUIRE_TERMS;
  });

  it("forces 3D Secure at or above the threshold, not below", async () => {
    const high = await protectedCheckoutParams({ amountUsd: THREE_DS_THRESHOLD_USD, submitMessage: "x" });
    expect(high.params.payment_method_options?.card?.request_three_d_secure).toBe("any");
    const low = await protectedCheckoutParams({ amountUsd: THREE_DS_THRESHOLD_USD - 0.01, submitMessage: "x" });
    expect(low.params.payment_method_options).toBeUndefined();
  });

  it("is card-only, needs a billing address and a Terms checkbox by default", async () => {
    const { params } = await protectedCheckoutParams({ amountUsd: 100, submitMessage: "All sales final" });
    expect(params.payment_method_types).toEqual(["card"]);
    expect(params.billing_address_collection).toBe("required");
    expect(params.consent_collection?.terms_of_service).toBe("required");
    expect(JSON.stringify(params.custom_text?.terms_of_service_acceptance)).toContain("https://shop.example/terms");
    expect(params.custom_text?.submit).toEqual({ message: "All sales final" });
    expect(params.automatic_tax).toBeUndefined();
  });

  it("turns on Stripe Tax and can turn off Terms via env", async () => {
    process.env.STRIPE_AUTOMATIC_TAX = "true";
    process.env.STRIPE_REQUIRE_TERMS = "false";
    const { params } = await protectedCheckoutParams({ amountUsd: 100, submitMessage: "x" });
    expect(params.automatic_tax).toEqual({ enabled: true });
    expect(params.consent_collection).toBeUndefined();
    expect(params.custom_text?.terms_of_service_acceptance).toBeUndefined();
  });

  it("captures the buyer's IP (first hop) and browser as evidence", async () => {
    const { evidenceMetadata } = await protectedCheckoutParams({ amountUsd: 100, submitMessage: "x" });
    expect(evidenceMetadata).toEqual({ client_ip: "203.0.113.9", user_agent: "TestBrowser/1.0" });
  });
});
