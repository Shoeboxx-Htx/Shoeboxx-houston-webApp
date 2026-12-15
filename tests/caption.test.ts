import { describe, expect, it } from "vitest";
import { buildCaption, hashtag } from "@/lib/stories/caption";

const base = {
  shortUrl: "shoeboxx.com/s/AB12C",
  shopName: "Shoeboxx Houston",
  city: "Houston, TX",
  instagramHandle: "shoeboxxhtx",
};

describe("buildCaption", () => {
  it("writes a single-pair Instagram caption with size, price and link", () => {
    const c = buildCaption(
      {
        ...base,
        pairs: [
          {
            brand: "Jordan",
            model: "Air Jordan 1 High OG",
            colorway: "Chicago",
            sizes: ["9", "10"],
            price: 450,
            unit: { size: "10", grade: "DS" },
          },
        ],
      },
      "instagram",
    );
    expect(c).toContain('Air Jordan 1 High OG "Chicago"');
    expect(c).toContain("Size 10 · Brand new");
    expect(c).toContain("$450");
    expect(c).toContain("Link in bio, or shoeboxx.com/s/AB12C");
    expect(c).toContain("#jordan");
    expect(c).toContain("#houstonsneakers");
    expect(c.match(/#/g)?.length).toBeLessThanOrEqual(5);
  });

  it("lists a drop and adds the IG handle on TikTok", () => {
    const c = buildCaption(
      {
        ...base,
        headline: "Fresh in",
        pairs: [
          { brand: "Nike", model: "Dunk Low", colorway: null, sizes: ["8"], price: 140 },
          { brand: "New Balance", model: "990v6", colorway: "Grey", sizes: [], price: null },
        ],
      },
      "tiktok",
    );
    expect(c.startsWith("Fresh in")).toBe(true);
    expect(c).toContain("• Nike Dunk Low · from $140");
    expect(c).toContain("• New Balance 990v6");
    expect(c).toContain("IG: @shoeboxxhtx");
    expect(c).toContain("#sneakertok");
  });

  it("shows was/now for a price drop", () => {
    const c = buildCaption(
      { ...base, wasPrice: 300, pairs: [{ brand: "Yeezy", model: "350", colorway: null, sizes: ["11"], price: 250 }] },
      "instagram",
    );
    expect(c).toContain("Price drop");
    expect(c).toContain("Now $250 (was $300)");
  });

  it("doesn't repeat the brand when the model already says it", () => {
    const c = buildCaption(
      { ...base, pairs: [{ brand: "Jordan", model: "Air Jordan 4", colorway: null, sizes: ["9"], price: 300 }] },
      "instagram",
    );
    expect(c).toContain("\nAir Jordan 4\n");
    expect(c).not.toContain("Jordan Air Jordan");
  });

  it("makes clean hashtags", () => {
    expect(hashtag("New Balance")).toBe("#newbalance");
    expect(hashtag("Onitsuka Tiger!")).toBe("#onitsukatiger");
    expect(hashtag("  ")).toBe("");
  });
});
