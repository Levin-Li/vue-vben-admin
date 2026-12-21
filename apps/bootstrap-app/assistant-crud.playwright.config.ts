import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'assistant-crud-real.spec.ts',
  timeout: 240000,
  expect: { timeout: 90000 },
  workers: 1,
  reporter: 'list',
  use: {
    channel: 'chrome',
    baseURL: 'http://127.0.0.1:5787',
    viewport: { width: 1560, height: 960 },
    actionTimeout: 10000,
    trace: 'off',
    screenshot: 'off',
    video: 'off',
  },
});
