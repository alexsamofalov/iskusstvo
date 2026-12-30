import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["iskusstvo.test", "*.iskusstvo.test"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // An avatar may be up to 5 MB, and travels through a server function to the API.
    serverActions: { bodySizeLimit: "6mb" },
  },
  // The library became two pages: its address opens Books, with its query (?mood=) kept.
  async redirects() {
    return [{ source: "/library", destination: "/books", permanent: true }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
