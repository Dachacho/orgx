import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
    environment: 'node',
    // Pin a zone where the local day and the UTC day differ, so a UTC-based
    // day calculation cannot pass the suite.
    env: { TZ: 'Pacific/Kiritimati' }
  }
})
