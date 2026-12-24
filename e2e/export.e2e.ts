import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData, send } from './app'

// Export (7.1, 9.1): the button's menu saves the scene on screen as GLB, OBJ or STL;
// THREERED_EXPORT_PATH stands in for the native save dialog, which a test cannot click.

const box = {
  id: 'box',
  name: 'Crate',
  geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
  position: [0, 0.5, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#c0392b'
}

test('Export > GLB writes the scene as a GLB file, says where and shows its check in the feed', async () => {
  const userData = freshUserData()
  const file = join(userData, 'crate.glb')
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [box] } }])
      await expect(button).toBeEnabled()
      await button.click()
      await page.getByRole('menuitem', { name: 'GLB' }).click()
      await expect(page.getByRole('menu')).toHaveCount(0)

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

test('Export > GLB embeds a texture as PNG and passes the check (11.3)', async () => {
  const userData = freshUserData()
  const file = join(userData, 'chest.glb')
  const chest = { ...box, texture: { pattern: 'planks', color2: '#5a3a1e', scale: 0.5 } }
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [chest] } }])
      await button.click()
      await page.getByRole('menuitem', { name: 'GLB' }).click()
      // 0 errors and 0 warnings from gltf-validator in main (7.2).
      await expect(page.locator('[data-row="export"]')).toHaveText(/Exported chest\.glb · valid$/)

      // GLB: 12-byte header, then the JSON chunk (length, type, data).
      const bytes = readFileSync(file)
      const gltf = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'))
      expect(gltf.images).toEqual([expect.objectContaining({ mimeType: 'image/png' })])
      const pbr = gltf.materials[0].pbrMetallicRoughness
      expect(pbr.baseColorTexture.index).toBe(0)
      // repeat = 1 / scale (11.1) travels as KHR_texture_transform.
      expect(pbr.baseColorTexture.extensions.KHR_texture_transform.scale).toEqual([2, 2])
      // The texture holds both colours, so the material colour is white (glTF default when left out).
      expect(pbr.baseColorFactor).toBeUndefined()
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
      const button = page.getByRole('button', { name: 'Export' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [box] } }])
      await button.click()
      await page.getByRole('menuitem', { name: 'GLB' }).click()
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

test('the menu works from the keyboard and Export > OBJ writes the shape only (9.1)', async () => {
  const userData = freshUserData()
  const file = join(userData, 'crate.obj')
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export' })
      // The page is up (it renders the button) before the scene is sent, or the event is lost.
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [box] } }])
      await expect(button).toBeEnabled()
      await button.focus()
      await page.keyboard.press('Enter')
      await expect(page.getByRole('menuitem', { name: 'GLB' })).toBeFocused()
      // Esc closes the menu back to the button.
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
      await expect(button).toBeFocused()
      await page.keyboard.press('Enter')
      await page.keyboard.press('ArrowDown')
      await expect(page.getByRole('menuitem', { name: 'OBJ' })).toBeFocused()
      await page.keyboard.press('Enter')

      await expect(page.getByRole('status').filter({ hasText: 'Saved crate.obj' })).toBeVisible()
      const text = readFileSync(file, 'utf8')
      expect(text.startsWith('o Crate\n')).toBe(true)
      expect(text).toContain('\nv ')
      await expect(page.locator('[data-row="export"]')).toHaveText(/Exported crate\.obj$/)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('Export > STL writes a binary STL and a click outside closes the menu (9.1)', async () => {
  const userData = freshUserData()
  const file = join(userData, 'crate.stl')
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export' })
      // The page is up (it renders the button) before the scene is sent, or the event is lost.
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects: [box] } }])
      await expect(button).toBeEnabled()
      await button.click()
      await page.locator('[data-card="feed"]').click({ position: { x: 5, y: 5 } })
      await expect(page.getByRole('menu')).toHaveCount(0)
      await button.click()
      await page.getByRole('menuitem', { name: 'STL' }).click()

      await expect(page.getByRole('status').filter({ hasText: 'Saved crate.stl' })).toBeVisible()
      const bytes = readFileSync(file)
      // A box: 12 triangles of 50 bytes after the 84-byte header.
      expect(bytes.readUInt32LE(80)).toBe(12)
      expect(bytes.length).toBe(84 + 12 * 50)
      await expect(page.locator('[data-row="export"]')).toHaveText(/Exported crate\.stl$/)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('an extruded shape, plain, textured and as a boolean tool, exports as GLB, OBJ and STL (13.3)', async () => {
  const userData = freshUserData()
  const file = join(userData, 'arrow.glb')
  // An arrow outline, clockwise on purpose: three turns it.
  const arrow = [
    [0, 1],
    [1, 0],
    [0.5, 0],
    [0.5, -1],
    [-0.5, -1],
    [-0.5, 0],
    [-1, 0]
  ]
  const objects = [
    {
      ...box,
      id: 'arrow',
      name: 'Arrow',
      geometry: { kind: 'extrude', points: arrow, depth: 0.2 },
      position: [0, 1, 0],
      texture: { pattern: 'wood', color2: '#5a3a1e', scale: 0.5 }
    },
    {
      ...box,
      id: 'plate',
      name: 'Plate',
      position: [3, 0.5, 0],
      geometry: {
        kind: 'boolean',
        base: { kind: 'box', width: 2, height: 1, depth: 2 },
        steps: [
          {
            operation: 'subtract',
            geometry: { kind: 'extrude', points: arrow, depth: 0.5 },
            position: [0, 0.5, 0],
            rotation: [Math.PI / 2, 0, 0],
            scale: [0.5, 0.5, 1]
          }
        ]
      }
    }
  ]
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects } }])
      await expect(button).toBeEnabled()
      const exportAs = async (format: string) => {
        await button.click()
        await page.getByRole('menuitem', { name: format }).click()
        await expect(page.getByRole('status').filter({ hasText: 'Saved arrow.glb' })).toBeVisible()
        // The note goes after 3 s; the next export shows it again.
        await expect(page.getByText('Saved arrow.glb')).toHaveCount(0, { timeout: 5000 })
      }

      await exportAs('GLB')
      // 0 errors and 0 warnings from gltf-validator in main (7.2).
      await expect(page.locator('[data-row="export"]')).toHaveText(/Exported arrow\.glb · valid$/)
      expect(readFileSync(file).subarray(0, 4).toString('latin1')).toBe('glTF')

      // The test path keeps its name; the bytes are the chosen format.
      await exportAs('OBJ')
      const obj = readFileSync(file, 'utf8')
      expect(obj).toContain('o Arrow\n')
      expect(obj).toContain('o Plate\n')

      await exportAs('STL')
      const stl = readFileSync(file)
      const triangles = stl.readUInt32LE(80)
      // The arrow alone: 7 points -> 2 caps of 5 triangles + 7 sides of 2.
      expect(triangles).toBeGreaterThan(24)
      expect(stl.length).toBe(84 + triangles * 50)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('turned shapes, closed, open and as a boolean tool, export as valid GLB and STL (13.4)', async () => {
  const userData = freshUserData()
  const file = join(userData, 'vase.glb')
  const vase = [
    [0, 0],
    [0.6, 0.1],
    [0.4, 0.8],
    [0.5, 1.2],
    [0, 1.2]
  ]
  const objects = [
    {
      ...box,
      id: 'vase',
      name: 'Vase',
      geometry: { kind: 'lathe', points: vase, segments: 12 },
      position: [0, 0.6, 0],
      texture: { pattern: 'stone', color2: '#6b6b6b', scale: 0.3 }
    },
    {
      ...box,
      id: 'shade',
      name: 'Shade',
      // Open at both ends: a shell drawn from both sides.
      geometry: {
        kind: 'lathe',
        points: [
          [0.8, 0],
          [0.4, 0.6]
        ],
        segments: 8
      },
      position: [2, 0.3, 0]
    },
    {
      ...box,
      id: 'cup',
      name: 'Cup',
      position: [-2, 0.5, 0],
      geometry: {
        kind: 'boolean',
        base: { kind: 'box', width: 1, height: 1, depth: 1 },
        steps: [
          {
            operation: 'subtract',
            geometry: { kind: 'lathe', points: vase, segments: 12 },
            position: [0, 0.4, 0],
            rotation: [0, 0, 0],
            scale: [0.5, 0.5, 0.5]
          }
        ]
      }
    }
  ]
  try {
    const { app, page } = await launchApp(userData, { THREERED_EXPORT_PATH: file })
    try {
      const button = page.getByRole('button', { name: 'Export' })
      await expect(button).toBeDisabled()
      await send(app, [{ type: 'scene', scene: { objects } }])
      await expect(button).toBeEnabled()

      await button.click()
      await page.getByRole('menuitem', { name: 'GLB' }).click()
      // 0 errors and 0 warnings: no zero-area triangles where the profile meets the axis.
      await expect(page.locator('[data-row="export"]')).toHaveText(/Exported vase\.glb · valid$/)
      await expect(page.getByText('Saved vase.glb')).toHaveCount(0, { timeout: 5000 })

      await button.click()
      await page.getByRole('menuitem', { name: 'STL' }).click()
      await expect(page.getByRole('status').filter({ hasText: 'Saved vase.glb' })).toBeVisible()
      const stl = readFileSync(file)
      const triangles = stl.readUInt32LE(80)
      // The vase alone: 4 profile segments x 12 x 2, less 12 at each end on the axis.
      expect(triangles).toBeGreaterThan(72)
      expect(stl.length).toBe(84 + triangles * 50)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
