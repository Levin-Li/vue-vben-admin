import { defineConfig } from '@playwright/test';
import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  testMatch: 'zoom-coordinates.spec.ts',
  outputDir: './node_modules/.coordinates-results',
  timeout: 360000,
});
