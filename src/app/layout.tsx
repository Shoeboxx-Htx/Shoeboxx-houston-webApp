import type { Metadata } from "next";
import { Anton, Hanken_Grotesk, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { getSiteUrl } from "@/lib/env";
import { getShopSettings } from "@/lib/shop-settings";
import { ShopProvider } from "@/components/shop-provider";
import "./globals.css";

// Heavy condensed display — echoes the blocky "BOXX" logotype
const anton = Anton({
  variable: "--font-anton",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

// Clean grotesque body with real tabular figures for prices
const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShopSettings();
  return {
    metadataBase: new URL(getSiteUrl()),
    title: {
      default: `${shop.name} — Sneakers & Designer, Curated`,
      template: `%s · ${shop.name}`,
    },
    description:
      shop.tagline ??
      `${shop.cityLabel}'s home for premium sneakers and designer apparel — new and certified pre-owned, one pair at a time. Every used pair inspected, graded, and photographed.`,
    openGraph: {
      type: "website",
      siteName: shop.name,
      locale: "en_US",
    },
    twitter: { card: "summary_large_image" },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const shop = await getShopSettings();
  return (
    <html
      lang="en"
      className={`${anton.variable} ${hanken.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <ShopProvider value={shop}>
          {children}
          <Toaster />
        </ShopProvider>
      </body>
    </html>
  );
}
