import { defineConfig } from '@playwright/test';
import base from './playwright.config';
const port = 3106;
export default defineConfig({
  ...base,
  testDir: './qa/tournament',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 600_000,
  outputDir: 'test-results/tournament',
  use: { ...base.use, baseURL: `http://localhost:${port}` },
  webServer: {
    command: `npm run build && npm run start -- -H 127.0.0.1 -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    env: { E2E_ALLOW_DELAY: '1', NODE_ENV: 'production' },
    timeout: 240_000,
  },
});
