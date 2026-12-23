import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData, send } from './app'

// Export GLB (7.1): the button saves the scene on screen; THREERED_EXPORT_PATH stands in for the
// native save dialog, which a test cannot click.

const box = {
  id: 'box',
  name: 'Crate',
  geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
  position: [0, 0.5, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#c0392b'
}

test('Export GLB writes the scene as a GLB file, says where and shows its check in the feed', async () => {
  const userData = freshUserData()
  const file = join(userData, 'crate.glb')
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export GLB' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [box] } }])
      await expect(button).toBeEnabled()
      await button.click()

      await expect(page.getByRole('status').filter({ hasText: 'Saved crate.glb' })).toBeVisible()
      expect(existsSync(file)).toBe(true)
      const bytes = readFileSync(file)
      expect(bytes.subarray(0, 4).toString('latin1')).toBe('glTF')
      expect(bytes.toString('latin1')).toContain('"name":"Crate"')
      // gltf-validator checked the saved file: its result is a feed row (7.2).
      await expect(page.locator('[data-row="export"]')).toHaveText(/Exported crate\.glb · valid$/)
      // The note goes after 3 s.
      await expect(page.getByText('Saved crate.glb')).toHaveCount(0, { timeout: 5000 })
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('a failed save shows the error note', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData, {
      THREERED_EXPORT_PATH: join(userData, 'missing', 'crate.glb')
    })
    try {
      const button = page.getByRole('button', { name: 'Export GLB' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [box] } }])
      await button.click()
      await expect(page.getByText('Could not save the file')).toBeVisible()
      // Nothing was saved, so nothing was checked.
      await expect(page.locator('[data-row="export"]')).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
