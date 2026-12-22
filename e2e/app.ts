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
 * userData directory; pass the same directory twice to test what survives a restart. `env` adds
 * variables such as `THREERED_EXPORT_PATH`.
 */
export async function launchApp(
  userData: string,
  env: Record<string, string> = {}
): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: ['.'],
    env: { ...process.env, THREERED_HIDE_WINDOW: '1', THREERED_USER_DATA: userData, ...env }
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

/** Asks the window for a front snapshot of `document` the way main does (4.6), right after `events`. */
export function snapshotAfter(
  app: ElectronApplication,
  events: unknown[],
  document: unknown
): Promise<string | undefined> {
  return app.evaluate(
    async ({ BrowserWindow, ipcMain }, { events, document }) => {
      const window = BrowserWindow.getAllWindows()[0]
      const reply = new Promise<{ png?: string }>((resolve) => {
        // The test takes the reply channel over from the app's broker for this one request.
        ipcMain.removeHandler('3red:view:rendered')
        ipcMain.handle('3red:view:rendered', (_event, payload) => resolve(payload))
      })
      for (const event of events) window?.webContents.send('3red:agent:event', event)
      window?.webContents.send('3red:view:render', {
        requestId: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
        angle: 'front',
        document
      })
      return (await reply).png
    },
    { events, document }
  )
}

/** Sends agent events to the window, as main does during a run. */
export function send(app: ElectronApplication, events: unknown[]): Promise<void> {
  return app.evaluate(({ BrowserWindow }, events) => {
    for (const event of events)
      BrowserWindow.getAllWindows()[0]?.webContents.send('3red:agent:event', event)
  }, events)
}
