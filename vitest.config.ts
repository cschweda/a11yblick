import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"],
    testTimeout: 30_000,
    // Browser-backed files each start Chromium; too many at once makes page
    // timing, and so the tests, unsteady.
    maxWorkers: 3,
    hookTimeout: 30_000,
  },
});
