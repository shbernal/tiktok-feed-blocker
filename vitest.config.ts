import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    // `e2e/**` is Playwright's; `.e2e/**` is the gitignored local area for
    // real-site profiles and throwaway probe specs. Vitest owns neither.
    exclude: [...configDefaults.exclude, 'e2e/**', '.e2e/**'],
    environmentOptions: {
      jsdom: {
        url: 'https://www.tiktok.com/',
      },
    },
    setupFiles: ['./src/test/setup.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      // A ratchet, not a target: set a couple of points below the measured
      // numbers so an unrelated change cannot quietly erode coverage, while
      // leaving room for small refactors. Raise these when coverage rises.
      // The text reporter omits fully covered files; that is `skipFull`
      // behaviour, not a gap in the report.
      thresholds: {
        statements: 93,
        branches: 87,
        functions: 93,
        lines: 93,
      },
    },
  },
})
