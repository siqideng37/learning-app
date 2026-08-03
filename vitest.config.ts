import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    globals: true,
    passWithNoTests: true,
    // DB-backed tests each spin up an in-memory PGlite (WASM Postgres) instance,
    // create the vector extension, and replay migrations — legitimately slow
    // setup that can exceed the 5s default under parallel load. Raise the
    // timeouts so the suite is reliable, not flaky.
    testTimeout: 30000,
    hookTimeout: 30000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
