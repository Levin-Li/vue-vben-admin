import process from 'node:process';

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: [
    'interface-scale-real.spec.ts',
    'menu-search.spec.ts',
    'tabbar-crud-real.spec.ts',
    'crud-fit-real.spec.ts',
    'preferences-geometry-real.spec.ts',
    'preferences-galaxy-real.spec.ts',
    'preferences-jade-real.spec.ts',
  ],
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  outputDir: '/tmp/levin-interface-scale-real-browser',
  use: {
    baseURL: process.env.INTERFACE_SCALE_ORIGIN || 'http://127.0.0.1:15669',
    ...(process.env.LEVIN_EDGE_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.LEVIN_EDGE_EXECUTABLE } }
      : { channel: 'chrome' }),
    headless: true,
    viewport: { width: 1920, height: 1080 },
  },
});
