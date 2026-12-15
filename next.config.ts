import type { NextConfig } from "next";

/**
 * Next 16 refuses to optimize images from private IPs. Allow it only when the
 * app points at a local Supabase (`supabase start`), never for a hosted one.
 */
const localSupabase = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");

const nextConfig: NextConfig = {
  images: {
    dangerouslyAllowLocalIP: localSupabase,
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
