import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'preferences-access.spec.ts',
  workers: 1,
  outputDir: '/tmp/levin-preferences-access-browser',
  use: { channel: 'chrome', headless: true },
});
