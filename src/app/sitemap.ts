import type { MetadataRoute } from "next";
import { getAllLiveSlugs } from "@/lib/queries/products";
import { getSiteUrl } from "@/lib/env";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = getSiteUrl();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${base}/shop`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/drops`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${base}/deals`, lastModified: now, changeFrequency: "hourly", priority: 0.8 },
    { url: `${base}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/sell`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${base}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.4 },
    { url: `${base}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];

  let products: MetadataRoute.Sitemap = [];
  try {
    const slugs = await getAllLiveSlugs();
    products = slugs.map((slug) => ({
      url: `${base}/product/${slug}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.8,
    }));
  } catch {
    // DB unavailable at build — static routes still ship.
  }

  return [...staticRoutes, ...products];
}
