import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  // Bun reserva los sufijos .test.ts y .spec.ts para su propia suite.
  testMatch: "**/*.browser.ts",
  forbidOnly: !!process.env.CI,
  workers: 2,
  globalTimeout: 120_000,
  outputDir: ".scratch/playwright",
  use: { browserName: "chromium", trace: "retain-on-failure" },
});
