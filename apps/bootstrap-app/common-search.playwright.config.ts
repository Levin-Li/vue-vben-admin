import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'common-search.spec.ts',
  workers: 1,
  timeout: 240_000,
  outputDir: 'node_modules/.cache/common-search-results',
  use: {
    channel: 'chrome',
    headless: true,
    viewport: { width: 1680, height: 1000 },
  },
  webServer: {
    command: 'node tests/e2e/fixtures/common-search-server.mjs',
    url: 'http://127.0.0.1:5678/common-search',
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
