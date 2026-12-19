import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData } from './app'

test('the right panel shows the status, 3D view and feed cards in their idle state', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const panel = page.locator('[data-region="panel"]')
      const status = panel.locator('[data-card="status"]')
      const scene = panel.locator('[data-card="scene"]')
      const feed = panel.locator('[data-card="feed"]')
      await expect(status.locator('[data-status="idle"]')).toBeVisible()
      await expect(scene.locator('canvas')).toBeVisible()
      await expect(feed.locator('li')).toHaveCount(0)

      // Mockup B: 48 px status card, 226 px feed card, the 3D view takes the rest.
      const [statusBox, sceneBox, feedBox] = await Promise.all(
        [status, scene, feed].map((card) => card.boundingBox())
      )
      expect(statusBox?.height).toBe(48)
      expect(feedBox?.height).toBe(226)
      expect(sceneBox?.height ?? 0).toBeGreaterThan(400)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
