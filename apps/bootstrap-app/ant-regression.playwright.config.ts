import { defineConfig } from '@playwright/test';
import real from './interface-scale-real.playwright.config';

export default defineConfig({
  ...real,
  testMatch: 'ant-regression.spec.ts',
  outputDir: './node_modules/.ant-reg-results',
  timeout: 1800000,
});
