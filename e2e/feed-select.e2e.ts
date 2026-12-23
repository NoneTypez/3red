import type { ElectronApplication, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData, send, snapshotAfter } from './app'

// Feed row click (4.8): selects the row's object in the 3D view with an indigo edge outline.

const box = {
  id: 'box',
  name: 'Crate',
  geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
  position: [0, 0.5, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#c0392b'
}
const scene = { objects: [box] }
// One pixel PNG: the feed shows whatever the tool sent.
const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='

/** A finished run that added Crate (plus a render_view row with a snapshot when asked). */
async function finishedRun(app: ElectronApplication, page: Page, withSnapshot = false) {
  await expect(page.locator('[data-card="scene"] canvas')).toBeVisible()
  await send(app, [
    { type: 'status', status: 'running' },
    { type: 'tool', name: 'mcp__scene__add_primitive', target: 'Crate', shape: 'box' },
    ...(withSnapshot
      ? [
          { type: 'snapshot', toolUseId: 'toolu_1', png },
          { type: 'tool', name: 'mcp__scene__render_view', angle: 'front', toolUseId: 'toolu_1' }
        ]
      : []),
    { type: 'scene', scene },
    { type: 'status', status: 'done' }
  ])
  // Past every fade, glide and the glow fade-out.
  await page.waitForTimeout(600)
}

test('clicking a feed row outlines its object, and snapshots never show the outline', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      // Two rows: the last step (render_view) is raised until another row is selected.
      await finishedRun(app, page, true)
      const rows = page.locator('[data-card="feed"] [data-row="tool"]')
      await expect(page.locator('[data-card="feed"] [data-last="true"]')).toHaveClass(
        /bg-surface-raised/
      )
      const canvas = page.locator('[data-card="scene"] canvas')
      const before = await canvas.screenshot()
      const plain = await snapshotAfter(app, [], scene)

      await page.getByTitle('Select in scene').click()
      await expect(canvas).toHaveAttribute('data-selected', 'box')
      const clear = page.getByTitle('Clear selection')
      await expect(clear).toHaveAttribute('aria-pressed', 'true')
      // The row text, object name included, stays the button's accessible name.
      await expect(clear).toHaveAccessibleName(/Crate/)
      // Only the selected row is raised: the last-step highlight is off.
      await expect(rows.filter({ has: clear })).toHaveClass(/bg-surface-raised/)
      await expect(rows.and(page.locator('.bg-surface-raised'))).toHaveCount(1)
      // The outline is drawn on the next frame: retry until the canvas differs.
      await expect.poll(async () => (await canvas.screenshot()).equals(before)).toBe(false)
      expect(plain).toBeTruthy()
      expect(await snapshotAfter(app, [], scene)).toBe(plain)

      await clear.click()
      await expect(canvas).not.toHaveAttribute('data-selected')
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('Esc closes an open snapshot first, then clears the selection', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await finishedRun(app, page, true)
      const canvas = page.locator('[data-card="scene"] canvas')
      await page.getByTitle('Select in scene').click()
      await expect(canvas).toHaveAttribute('data-selected', 'box')

      const large = page.locator('[data-card="scene"] [data-snapshot]')
      await page.locator('[data-card="feed"] [data-row="tool"] button:has(img)').click()
      await expect(large).toBeVisible()

      await page.keyboard.press('Escape')
      await expect(large).toHaveCount(0)
      await expect(canvas).toHaveAttribute('data-selected', 'box')

      await page.keyboard.press('Escape')
      await expect(canvas).not.toHaveAttribute('data-selected')
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('removing the selected object clears the selection', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await finishedRun(app, page)
      const canvas = page.locator('[data-card="scene"] canvas')
      await page.getByTitle('Select in scene').click()
      await expect(canvas).toHaveAttribute('data-selected', 'box')

      await send(app, [{ type: 'scene', scene: { objects: [] } }])
      await expect(canvas).not.toHaveAttribute('data-selected')
      await expect(page.getByTitle('Clear selection')).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('Esc in the export menu closes only the menu, the selection stays (9.1)', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await finishedRun(app, page, true)
      const canvas = page.locator('[data-card="scene"] canvas')
      await page.getByTitle('Select in scene').click()
      await expect(canvas).toHaveAttribute('data-selected', 'box')

      await page.getByRole('button', { name: 'Export' }).click()
      await expect(page.getByRole('menuitem', { name: 'GLB' })).toBeFocused()
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
      await expect(canvas).toHaveAttribute('data-selected', 'box')
      await expect(page.getByTitle('Clear selection')).toHaveAttribute('aria-pressed', 'true')
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
