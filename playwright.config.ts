import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.ts/,
  timeout: 45000,
  use: {
    channel: process.env.PW_CHANNEL || 'chrome',
    baseURL: 'http://localhost:4182',
    viewport: { width: 390, height: 844 },
  },
  webServer: {
    command: 'PULSO_TEST=1 npm run preview -- --port 4182 --strictPort --bypass-lock',
    url: 'http://localhost:4182',
    reuseExistingServer: false,
  },
})
