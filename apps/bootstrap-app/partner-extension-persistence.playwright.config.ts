import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'partner-extension-persistence.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 30_000,
  outputDir: '/tmp/codex-partner-editor-browser',
  use: { channel: 'chrome', headless: true, trace: 'off', video: 'off' },
});
