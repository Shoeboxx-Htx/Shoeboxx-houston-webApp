import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Supabase Storage (public objects + on-the-fly render transforms).
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/**",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
        pathname: "/storage/v1/**",
      },
    ],
    formats: ["image/avif", "image/webp"],
  },
  experimental: {
    // Server Actions handle mutations; images upload client -> Storage directly,
    // so the app never needs a large request body limit.
    serverActions: { bodySizeLimit: "1mb" },
  },
};

export default nextConfig;
