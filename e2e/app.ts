import { type ElectronApplication, _electron as electron, type Page } from '@playwright/test'

/** Launches the built app with a hidden window (never shown, never takes focus). */
export async function launchApp(): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, THREERED_HIDE_WINDOW: '1' }
  })
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  return { app, page }
}
