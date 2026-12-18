import process from 'node:process';

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: [
    'crud-initial-page-size.spec.ts',
    'interface-scale.spec.ts',
    'dynamic-lengths.spec.ts',
    'rem-fonts.spec.ts',
    'rem-layout.spec.ts',
    'page-display-rem.spec.ts',
    'adaptive-controls.spec.ts',
    'ant-controls.spec.ts',
    'vendor-runtime.spec.ts',
    'preferences-rem.spec.ts',
    'report-workflow-rem.spec.ts',
  ],
  workers: 1,
  timeout: 90_000,
  outputDir: '/tmp/levin-interface-scale-browser',
  use: {
    ...(process.env.LEVIN_EDGE_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.LEVIN_EDGE_EXECUTABLE } }
      : { channel: 'chrome' }),
    headless: true,
    viewport: { width: 1920, height: 1080 },
  },
});
