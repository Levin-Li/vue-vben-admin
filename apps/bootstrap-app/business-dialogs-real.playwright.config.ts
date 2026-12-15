import { defineConfig } from '@playwright/test';

import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  outputDir: './node_modules/.rem-dialog-results',
  testMatch: 'business-dialogs-real.spec.ts',
  use: { ...real.use, serviceWorkers: 'block' },
});
