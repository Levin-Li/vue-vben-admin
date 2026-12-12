import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'interface-scale-native.spec.ts',
  workers: 1,
  timeout: 90_000,
  outputDir: '/tmp/levin-interface-scale-native-browser',
});
