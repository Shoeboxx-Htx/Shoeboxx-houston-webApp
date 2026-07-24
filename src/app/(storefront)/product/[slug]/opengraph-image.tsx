import { ImageResponse } from "next/og";
import { getProductBySlug } from "@/lib/queries/products";
import { fromPrice, isSoldOut } from "@/lib/domain/product";

export const runtime = "nodejs";
export const alt = "Shoeboxx Houston";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);

  const brand = product?.brand ?? "Shoeboxx";
  const title = product ? product.colorway ?? product.model : "Houston";
  const price = product ? fromPrice(product) : null;
  const sold = product ? isSoldOut(product) : false;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background:
            "radial-gradient(120% 100% at 80% -10%, #2a2113 0%, #0a0a0a 55%)",
          padding: "72px",
          color: "#f5f3ef",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, fontWeight: 800, letterSpacing: 1 }}>
          <span>SHOE</span>
          <span style={{ color: "#c9a24b" }}>BOXX</span>
          <span style={{ color: "#8a8a8a", fontSize: 18, marginLeft: 14, alignSelf: "center", letterSpacing: 6 }}>
            HOUSTON
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 28, textTransform: "uppercase", letterSpacing: 4, color: "#c9a24b" }}>
            {brand}
          </div>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.05, marginTop: 8, maxWidth: 1000 }}>
            {title}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontSize: 44, fontWeight: 800, color: "#c9a24b" }}>
            {sold ? "SOLD" : price != null ? `$${price.toLocaleString()}` : ""}
          </div>
          <div style={{ fontSize: 22, color: "#9a9a9a" }}>
            Certified pre-owned & deadstock
          </div>
        </div>
      </div>
    ),
    { ...size },
  );
}
