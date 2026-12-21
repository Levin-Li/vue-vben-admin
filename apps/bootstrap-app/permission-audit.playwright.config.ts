import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'permission-audit.spec.ts',
  workers: 1,
  timeout: 240000,
  expect: { timeout: 30000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5788',
    channel: 'chrome',
    viewport: { width: 1550, height: 960 },
    screenshot: 'off',
    trace: 'off',
    video: 'off',
    actionTimeout: 12000,
  },
});
