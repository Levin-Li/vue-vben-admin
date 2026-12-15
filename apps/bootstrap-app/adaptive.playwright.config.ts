import real from './interface-scale-real.playwright.config';
import { defineConfig } from '@playwright/test';

export default defineConfig({
  ...real,
  testMatch: 'adaptive.spec.ts',
  timeout: 420000,
});
