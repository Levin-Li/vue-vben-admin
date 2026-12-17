import { defineConfig } from '@playwright/test';

import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  testMatch: ['adaptive.spec.ts', 'narrow-header.spec.ts'],
  timeout: 420_000,
});
