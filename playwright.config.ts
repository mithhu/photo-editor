import { defineConfig, devices } from '@playwright/test'

const onCI = !!process.env.CI
const port = Number(process.env.E2E_PORT ?? 4173)
const baseURL = `http://localhost:${port}`

// CI machines have no graphics card, so WebGL runs in software. The last two keep every request on this
// machine, including those of service workers.
const chromium = {
  launchOptions: {
    args: [
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
    ],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
}

const viewport = { width: 1280, height: 900 }

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: onCI,
  retries: onCI ? 1 : 0,
  // Drawing WebGL in software keeps about four processor cores busy per browser, which is all that GitHub's
  // machines have. The workflow splits the tests over several machines instead.
  workers: onCI ? 1 : 2,
  timeout: onCI ? 90_000 : 45_000,
  expect: { timeout: onCI ? 20_000 : 10_000 },
  // When something is broken for every test, stop in time to write the report
  maxFailures: onCI ? 8 : 0,
  globalTimeout: onCI ? 15 * 60_000 : 0,
  reporter: onCI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    // Requests made by a service worker can't be blocked in every browser. Its own test turns it on.
    serviceWorkers: 'block',
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: 'photosai-tour-completed', value: 'true' }] }],
    },
    // Recording takes about a third more processor time, so on GitHub only the second try is recorded
    trace: onCI ? 'on-first-retry' : 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      testIgnore: 'mobile.spec.ts',
      use: { ...devices['Desktop Chrome'], viewport, ...chromium },
    },
    {
      name: 'mobile',
      testMatch: 'mobile.spec.ts',
      use: { ...devices['Pixel 7'], ...chromium },
    },
    {
      name: 'webkit',
      testIgnore: ['mobile.spec.ts', 'service-worker.spec.ts'],
      use: { ...devices['Desktop Safari'], viewport },
    },
  ],
  webServer: {
    command: `pnpm exec vite preview --port ${port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
  },
})
