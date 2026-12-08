import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './test/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  // Every test owns its own mkdtemp sandbox, so only CPU and RAM bound the run.
  workers: process.env.CI ? 2 : 4,
  reporter: [['list']]
})
