import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // Playwright specs live in e2e/ and must not be collected by Vitest.
  test: { exclude: ["e2e/**", "node_modules/**"] },
});
