import process from 'node:process';

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'crud-zoom-height.spec.ts',
  workers: 1,
  timeout: 60_000,
  outputDir: '/tmp/levin-crud-zoom-height',
  use: {
    ...(process.env.LEVIN_EDGE_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.LEVIN_EDGE_EXECUTABLE } }
      : { channel: 'chrome' }),
    headless: true,
    viewport: { width: 1920, height: 1080 },
  },
});
