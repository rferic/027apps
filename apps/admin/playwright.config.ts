import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE_URL, E2E_OWNS_SERVER, E2E_PORT } from "./e2e/target";

/**
 * End-to-end tests against a real panel and a real local Supabase.
 *
 * A plain `npx playwright test` starts its own dev server on a dedicated port
 * (3103). It must not reuse a server already on 3003: that port belongs to the
 * dev proxy, and another checkout in this monorepo can be the one answering
 * there. Reusing it tests another branch's app and reports false failures.
 *
 * CI starts the server first and exports `E2E_BASE_URL`, which skips the
 * `webServer` block. A run creates its own `qa-e2e-*@test.local` accounts and
 * deletes them afterwards.
 */
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  // One worker: the flows share one instance's quota and settings.
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "retain-on-failure",
    video: "off",
    locale: "en-GB",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: E2E_OWNS_SERVER
    ? {
        command: `NEXT_DIST_DIR=.next-e2e PORT=${E2E_PORT} pnpm dev`,
        port: E2E_PORT,
        // A server on this port must be ours: reusing a foreign one is exactly
        // the bug this config avoids. Stop it or set E2E_BASE_URL explicitly.
        reuseExistingServer: false,
        timeout: 180_000,
      }
    : undefined,
});
