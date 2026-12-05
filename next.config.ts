import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Builds .next/standalone: server.js plus only the node_modules it needs, so the server runs it without installing.
  output: "standalone",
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
