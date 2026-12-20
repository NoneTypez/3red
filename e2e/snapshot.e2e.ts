import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData } from './app'

// render_view (4.6): the window renders a snapshot on main's request, and the feed shows it.

const box = {
  id: 'box',
  name: 'Crate',
  geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
  position: [0, 0.5, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#c0392b'
}

test('the window renders a 768 × 768 snapshot of the scene in the request', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await expect(page.locator('[data-card="scene"] canvas')).toBeVisible()
      // The window's own scene is empty: a picture of the box proves it applied the request's scene.
      const result = await app.evaluate(
        async ({ BrowserWindow, ipcMain, nativeImage }, document) => {
          const reply = new Promise<{ png?: string; error?: string }>((resolve) => {
            // The test takes the reply channel over from the app's broker for this one request.
            ipcMain.removeHandler('3red:view:rendered')
            ipcMain.handle('3red:view:rendered', (_event, payload) => resolve(payload))
          })
          BrowserWindow.getAllWindows()[0]?.webContents.send('3red:view:render', {
            requestId: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
            angle: 'front',
            document
          })
          const { png, error } = await reply
          if (!png) return { error }
          const image = nativeImage.createFromDataURL(`data:image/png;base64,${png}`)
          const bitmap = image.toBitmap()
          const colours = new Set<number>()
          for (let i = 0; i < bitmap.length; i += 4 * 97) colours.add(bitmap.readUInt32LE(i))
          return { size: image.getSize(), colours: colours.size }
        },
        { objects: [box] }
      )

      expect(result).toMatchObject({ size: { width: 768, height: 768 } })
      expect(result.colours ?? 0).toBeGreaterThan(3)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('a snapshot row opens the large snapshot; Esc, close, a second click and a chat switch close it', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await expect(page.locator('[data-card="scene"] canvas')).toBeVisible()
      // One pixel PNG: the feed shows whatever the tool sent.
      const png =
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
      await app.evaluate(({ BrowserWindow }, png) => {
        const send = (event: unknown) =>
          BrowserWindow.getAllWindows()[0]?.webContents.send('3red:agent:event', event)
        send({ type: 'status', status: 'running' })
        // The snapshot first: the store keeps it until its line comes.
        send({ type: 'snapshot', toolUseId: 'toolu_1', png })
        send({
          type: 'tool',
          name: 'mcp__scene__render_view',
          angle: 'front',
          toolUseId: 'toolu_1'
        })
        send({ type: 'status', status: 'done' })
      }, png)

      const row = page.locator('[data-card="feed"] [data-row="tool"] button')
      const large = page.locator('[data-card="scene"] [data-snapshot]')
      await expect(row.locator('img')).toHaveAttribute('src', `data:image/png;base64,${png}`)
      const preview = await row.locator('img').boundingBox()
      expect(preview).toMatchObject({ width: 37, height: 21 })

      await row.click()
      await expect(large).toBeVisible()
      expect((await large.boundingBox())?.width).toBe(256)
      await page.keyboard.press('Escape')
      await expect(large).toHaveCount(0)

      await row.click()
      await large.locator('button').click()
      await expect(large).toHaveCount(0)

      await row.click()
      await row.click()
      await expect(large).toHaveCount(0)

      await row.click()
      await expect(large).toBeVisible()
      await page.evaluate(() => window.threeRed.newConversation())
      await expect(large).toHaveCount(0)
      await expect(page.locator('[data-card="feed"] [data-row="tool"]')).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
