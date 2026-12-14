import { NextResponse } from "next/server";
import { getShopSettings } from "@/lib/shop-settings";

/** Web app manifest for the installable admin (Add to Home Screen). */
export async function GET() {
  const shop = await getShopSettings();
  return NextResponse.json(
    {
      name: `${shop.name} Admin`,
      short_name: `${shop.shortName} Admin`,
      id: "/admin/",
      start_url: "/admin/orders",
      scope: "/admin/",
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#0a0a0a",
      icons: [
        { src: "/pwa-icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
      shortcuts: [
        { name: "Orders", url: "/admin/orders" },
        { name: "Scan", url: "/admin/scan" },
      ],
    },
    { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=3600" } },
  );
}
