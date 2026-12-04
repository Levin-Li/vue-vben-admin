import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'page-user-org-summary.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 30_000,
  outputDir: '/tmp/page-user-org-browser',
  use: {
    channel: 'chrome',
    headless: true,
    trace: 'off',
    video: 'off',
    viewport: { width: 1440, height: 900 },
  },
});
