import { defineConfig, devices } from '@playwright/test'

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
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 3 : 2,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['github'], ['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    // Requests made by a service worker can't be blocked in every browser. Its own test turns it on.
    serviceWorkers: 'block',
    storageState: {
      cookies: [],
      origins: [{ origin: baseURL, localStorage: [{ name: 'photosai-tour-completed', value: 'true' }] }],
    },
    trace: 'retain-on-failure',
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
