import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { type ElectronApplication, _electron as electron, type Page } from '@playwright/test'

/** A fresh, empty userData directory, so tests never read or write the owner's app data. */
export function freshUserData(): string {
  return mkdtempSync(join(tmpdir(), '3red-e2e-'))
}

/** Deletes a userData directory made by freshUserData once the test is done with it. */
export function removeUserData(dir: string): void {
  rmSync(dir, { recursive: true, force: true })
}

/**
 * Launches the built app with a hidden window (never shown, never takes focus) on the given
 * userData directory; pass the same directory twice to test what survives a restart.
 */
export async function launchApp(
  userData: string
): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, THREERED_HIDE_WINDOW: '1', THREERED_USER_DATA: userData }
  })
  try {
    // Well under the 30 s test timeout (two launches fit), so the catch below can still run.
    const page = await app.firstWindow({ timeout: 10_000 })
    await page.waitForLoadState('domcontentloaded')
    return { app, page }
  } catch (error) {
    // No window: close Electron so a failed launch leaves no process behind.
    await app.close()
    throw error
  }
}
