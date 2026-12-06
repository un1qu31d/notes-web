import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
      // Tests run server modules outside React Server Components; the marker would throw there.
      "server-only": fileURLToPath(new URL("node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // lib/notes-client throws without it; tests never call the API.
    env: { NEXT_PUBLIC_API_URL: "http://localhost:0" },
  },
})
