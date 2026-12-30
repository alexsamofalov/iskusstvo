import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["iskusstvo.test", "*.iskusstvo.test"],
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // An avatar may be up to 5 MB, and travels through a server function to the API.
    serverActions: { bodySizeLimit: "6mb" },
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
