import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Builds .next/standalone: server.js plus only the node_modules it needs, so the server runs it without installing.
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // nginx forwards its own host to Next, not the public one, so Next's CSRF check sees the
      // browser's Origin (notes.ch1l4v3r7.com) as cross-site and rejects every form submit.
      // Listing the public host fixes that. (So would nginx sending `X-Forwarded-Host $host`.)
      allowedOrigins: ["notes.ch1l4v3r7.com"],
    },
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
