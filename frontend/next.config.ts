import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["iskusstvo.test", "*.iskusstvo.test"],
  cacheComponents: true,
  partialPrefetching: true,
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
