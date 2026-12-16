import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  workers: 1,
  timeout: 45000,
  use: {
    baseURL: process.env['ZEP_TEST_BASE_URL'] ?? 'http://localhost:4200',
    channel: process.env['ZEP_BROWSER_CHANNEL'] ?? 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'npm start',
    url: process.env['ZEP_TEST_BASE_URL'] ?? 'http://localhost:4200',
    timeout: 120000,
    reuseExistingServer: true,
  },
});
