import { defineConfig, devices } from "@playwright/test";

// End-to-end: starts the mock (no random slowness or 503s, so the test is
// deterministic) and the web app on their own ports, then drives a real browser.
const MOCK_PORT = 4100;
const WEB_PORT = 3100;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  // The dev server compiles a route on its first visit, which can take a few seconds.
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    // Uses the Chrome installed on the machine; set PW_CHANNEL="" to use
    // Playwright's own Chromium (`npx playwright install chromium`).
    channel: process.env.PW_CHANNEL ?? "chrome",
    ...devices["Pixel 7"],
    viewport: { width: 360, height: 780 },
  },
  webServer: [
    {
      command: `node ../mock/src/server.ts`,
      url: `http://localhost:${MOCK_PORT}/dev/chaos`,
      env: { PORT: String(MOCK_PORT), MOCK_SLOW_RATE: "0", MOCK_PLAY_FAIL_RATE: "0" },
      reuseExistingServer: false,
    },
    {
      command: `npx next dev --port ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/sign-in`,
      env: { NEXT_PUBLIC_API_URL: `http://localhost:${MOCK_PORT}`, NEXT_PUBLIC_RQ_DEVTOOLS: "false", NEXT_PUBLIC_DEMO_TOOLS: "true", HIDE_DEV_INDICATOR: "1" },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
