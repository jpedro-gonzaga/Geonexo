import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 45000,
  workers: 2,
  use: {
    baseURL: process.env.GEONEXO_TEST_URL ?? 'http://127.0.0.1:5173',
    viewport: { width: 1440, height: 960 },
  },
  projects: [
    { name: 'chromium', use: {
      ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 },
      channel: process.platform === 'win32' ? 'chrome' : undefined,
      launchOptions: { args: ['--enable-unsafe-swiftshader'] },
    } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: { width: 1440, height: 960 } } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: { width: 1440, height: 960 } } },
  ],
})
