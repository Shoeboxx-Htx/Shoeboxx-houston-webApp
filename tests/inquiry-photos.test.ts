/** Seller photo path validation (src/lib/inquiry-photos.ts). No DB needed. */
import { describe, it, expect } from "vitest";
import { isInquiryPhotoPath } from "@/lib/inquiry-photos";

describe("isInquiryPhotoPath", () => {
  it("accepts server-issued paths", () => {
    expect(isInquiryPhotoPath("inquiries/3f2b8c1e-9a4d-4e2f-8b1a-0c9d7e6f5a4b.jpg")).toBe(true);
  });
  it("rejects anything else", () => {
    for (const p of [
      "products/3f2b8c1e-9a4d-4e2f-8b1a-0c9d7e6f5a4b.jpg", // another folder
      "inquiries/../products/x.jpg", // traversal
      "inquiries/not-a-uuid.jpg",
      "inquiries/3f2b8c1e-9a4d-4e2f-8b1a-0c9d7e6f5a4b.png",
      "https://evil.example/x.jpg",
      "",
      null,
      42,
    ]) {
      expect(isInquiryPhotoPath(p)).toBe(false);
    }
  });
});
