import { defineConfig } from '@playwright/test';
import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  testMatch: 'extra-zoom.spec.ts',
  outputDir: './node_modules/.extra-results',
  timeout: 360000,
});
