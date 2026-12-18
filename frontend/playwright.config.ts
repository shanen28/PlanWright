import { defineConfig } from "@playwright/test";

// Run once: `npx playwright install chromium`. Then: `npm run e2e` from the repo root.
export default defineConfig({
  testDir: "./e2e",
  use: { baseURL: "http://localhost:5173", trace: "retain-on-failure" },
  webServer: { command: "npm run dev -- --port 5173", url: "http://localhost:5173", reuseExistingServer: true, timeout: 60_000 },
});
