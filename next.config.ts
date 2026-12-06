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
      // The API takes notes up to 1,000,000 characters, up to ~4 MB as UTF-8 (plus JSON escaping).
      // Above the 1 MB default, saves of a long note failed and retried forever.
      bodySizeLimit: "5mb",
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
