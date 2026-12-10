import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.PORT ?? 3000);
const fit = process.env.PILABALL_FIT === "1";
const baseURL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  grep: fit ? /@fit\b/ : undefined,
  grepInvert: fit ? undefined : /@fit\b/,
  fullyParallel: true,
  // Keep local Realtime traffic and concurrent layout work within the stack's capacity.
  workers: 2,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    // A stuck tap fails at that step, not as a bare test timeout.
    actionTimeout: 10_000,
  },
  // Mobile-first app: test on a phone-sized Chromium viewport.
  projects: [{ name: "mobile-chromium", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    // Lets e2e/skeleton.spec.ts slow the server's data per request (cookie e2e_delay_ms).
    env: { E2E_ALLOW_DELAY: "1" },
    timeout: 240_000,
  },
});
