import { defineConfig } from '@playwright/test'

// End-to-end tests drive the built app (`npm run build` first) through Playwright's Electron
// support; `npm run e2e` does both. Windows stay hidden (THREERED_HIDE_WINDOW in e2e/app.ts).
export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.e2e.ts',
  workers: 1,
  timeout: 30_000,
  reporter: 'list'
})
