import { defineConfig } from "vitest/config";

export default defineConfig({
  // Vite resolves the "@/..." paths from tsconfig itself now.
  resolve: { tsconfigPaths: true },
  test: {
    environment: "node",
    setupFiles: ["./tests/setup.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
