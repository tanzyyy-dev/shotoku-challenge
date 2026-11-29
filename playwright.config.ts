import { defineConfig, devices } from '@playwright/test'

const edgePath = process.env.TEST_EDGE_PATH

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 80_000,
  expect: { timeout: 14_000 },
  use: {
    baseURL: 'http://127.0.0.1:4173/shotoku-challenge/',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node tests/serve.mjs',
    url: 'http://127.0.0.1:4173/shotoku-challenge/',
  },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], channel: 'chrome' } },
    { name: 'firefox', use: devices['Desktop Firefox'] },
    { name: 'webkit', use: devices['Desktop Safari'] },
    { name: 'iphone', use: devices['iPhone 13'] },
    { name: 'android', use: devices['Pixel 7'] },
    ...(process.env.TEST_EDGE || edgePath ? [{
      name: 'edge',
      use: { ...devices['Desktop Edge'], channel: 'msedge', launchOptions: { executablePath: edgePath } },
    }] : []),
  ],
})
