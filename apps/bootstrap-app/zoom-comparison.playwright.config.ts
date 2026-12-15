import { defineConfig } from '@playwright/test';
import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  testMatch: 'zoom-comparison.spec.ts',
  outputDir: './node_modules/.zoom-results',
  timeout: 360000,
});
