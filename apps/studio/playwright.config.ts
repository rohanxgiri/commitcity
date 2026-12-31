import { defineConfig } from "@playwright/test";

const server = (port: number, env: Record<string, string> = {}) => ({
  command: `npx next start -H 127.0.0.1 -p ${port}`, url: `http://127.0.0.1:${port}/`, env, reuseExistingServer: false,
});
// Shaped like credentials so the page enables live mode. Every test answers /api/commits itself.
const placeholders = { GITHUB_APP_ID: "test", GITHUB_APP_INSTALLATION_ID: "1", GITHUB_APP_PRIVATE_KEY: "-----BEGIN not a key-----" };

/** Runs against the production build with the Chrome that is already installed. */
export default defineConfig({
  testDir: "e2e",
  testMatch: "*.spec.ts",
  timeout: 40_000,
  workers: 3,
  fullyParallel: true,
  reporter: "line",
  use: { channel: "chrome", baseURL: "http://127.0.0.1:3212", contextOptions: { reducedMotion: "reduce" } },
  webServer: [server(3212, placeholders), server(3213, { GITHUB_APP_ID: "" })],
});
