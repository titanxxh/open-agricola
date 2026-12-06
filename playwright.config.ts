import { defineConfig } from '@playwright/test'
import { pinnedAssetHostArgs } from './e2e-tests/helpers/pinned-asset-host'

const timingReport = `output/verification/timings/playwright-${new Date().toISOString().replace(/\D/g, '')}-${process.pid}.json`

export default defineConfig({
  testDir: './e2e-tests',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: [[process.env.CI ? 'dot' : 'list'], ['json', { outputFile: timingReport }]],
  globalSetup: './e2e-tests/helpers/pinned-asset-host.ts',
  ...(process.env.E2E_EXTENDED === '1' ? {} : { grepInvert: /@extended/ }),
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}-{platform}{ext}',
  use: {
    headless: true,
    screenshot: 'only-on-failure',
    viewport: { width: 1920, height: 1080 },
    baseURL: process.env.FRONTEND_URL ?? 'http://localhost:5173',
    launchOptions: { args: pinnedAssetHostArgs() },
    ...(process.env.RELEASE_SMOKE_PROXY ? {
      proxy: { server: process.env.RELEASE_SMOKE_PROXY, bypass: 'localhost,127.0.0.1,[::1],*.agricola.test' },
    } : {}),
  },
  outputDir: './output/playwright',
})
