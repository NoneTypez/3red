import type { ElectronApplication } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData } from './app'

// Live visualization (4.7): render_view snapshots show the final scene, never a frame of a fade, a
// glide or the live glow.

const box = {
  id: 'box',
  name: 'Crate',
  geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
  position: [0, 0.5, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#c0392b'
}
const document = { objects: [box] }

/** Asks the window for a front snapshot of `document` the way main does (4.6), right after `events`. */
function snapshotAfter(app: ElectronApplication, events: unknown[]): Promise<string | undefined> {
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

test('a snapshot taken mid-animation equals the settled snapshot', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await expect(page.locator('[data-card="scene"] canvas')).toBeVisible()
      await app.evaluate(({ BrowserWindow }) => {
        const send = (event: unknown) =>
          BrowserWindow.getAllWindows()[0]?.webContents.send('3red:agent:event', event)
        send({ type: 'status', status: 'running' })
        send({ type: 'tool', name: 'mcp__scene__add_primitive', target: 'Crate', shape: 'box' })
      })
      // The step is current: the next scene change fades in and glows.
      await expect(page.locator('[data-card="feed"] [data-row="tool"]')).toHaveCount(1)

      const during = await snapshotAfter(app, [{ type: 'scene', scene: document }])
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0]?.webContents.send('3red:agent:event', {
          type: 'status',
          status: 'done'
        })
      )
      // Past every fade, glide and the glow fade-out.
      await page.waitForTimeout(600)
      const after = await snapshotAfter(app, [])

      expect(during).toBeTruthy()
      expect(during === after).toBe(true)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
