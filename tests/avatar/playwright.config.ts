import { defineConfig } from '@playwright/test'
const production = process.env.AVATAR_PREVIEW === '1'
export default defineConfig({
  testDir: '.',
  outputDir: '../../app/.test-results',
  workers: 1,
  timeout: 60000,
  testMatch: production ? 'production.spec.ts' : 'avatar.spec.ts',
  use: {
    baseURL: 'http://127.0.0.1:4192',
    channel: process.env.CI ? undefined : 'chrome',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: production
      ? 'npm run preview -- --host 127.0.0.1 --port 4192 --strictPort --base /WhoSaysWhat/'
      : 'npm run dev -- --host 127.0.0.1 --port 4192 --strictPort',
    cwd: '../..',
    url:
      'http://127.0.0.1:4192' +
      (production ? '/WhoSaysWhat' : '') +
      '/avatar-preview.html',
    reuseExistingServer: !process.env.CI,
  },
})
