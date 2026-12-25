import process from 'node:process';
import { defineConfig } from '@playwright/test';
process.env.INTERFACE_SCALE_ORIGIN ||= 'http://127.0.0.1:5678';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['form-choice-presentation.spec.ts', 'crud-zoom-height.spec.ts'],
  workers: 1,
  timeout: 120_000,
  outputDir: '/tmp/levin-form-choice-results',
  use: {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1710, height: 1000 },
  },
  webServer: {
    command: 'node tests/e2e/fixtures/common-search-server.mjs',
    url: 'http://127.0.0.1:5678/common-search',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
