import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'crud-toolbar-height.spec.ts',
  workers: 1,
  use: {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
});
