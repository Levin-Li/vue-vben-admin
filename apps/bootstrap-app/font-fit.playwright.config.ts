import { defineConfig } from '@playwright/test';
import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  testMatch: 'font-fit.spec.ts',
  outputDir: './node_modules/.font-fit-results',
  timeout: 360000,
});
