import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'profile-mobile.spec.ts',
  workers: 1,
  timeout: 60_000,
  outputDir: '/tmp/levin-profile-mobile-test',
  use: {
    channel: 'chrome',
    headless: true,
    viewport: { width: 375, height: 812 },
  },
});
