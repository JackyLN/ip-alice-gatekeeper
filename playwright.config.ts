import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.e2e.ts',
  use: {
    baseURL: process.env.GATEKEEPER_TEST_WEB_URL ?? 'http://127.0.0.1:3000',
    channel: process.env.GATEKEEPER_TEST_CHROME_CHANNEL,
  },
})
