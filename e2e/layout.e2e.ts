import { expect, type Page, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData } from './app'

/** Rendered box of a layout region, in CSS px. */
async function box(page: Page, region: string) {
  const found = await page.locator(`[data-region="${region}"]`).boundingBox()
  if (!found) throw new Error(`Region ${region} is not rendered`)
  return found
}

test('the window has the three regions of DESIGN.md: 232 / 520 / 760 px', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await expect(page.locator('[data-region]')).toHaveCount(3)
      expect(await page.evaluate(() => window.innerWidth)).toBe(1512)

      const sidebar = await box(page, 'sidebar')
      const chat = await box(page, 'chat')
      const panel = await box(page, 'panel')
      expect([sidebar.x, sidebar.width]).toEqual([0, 232])
      expect([chat.x, chat.width]).toEqual([232, 520])
      expect([panel.x, panel.width]).toEqual([752, 760])

      await expect(page.locator('[data-region="panel"] canvas')).toBeVisible()
      await expect(page.locator('[data-region="chat"] form')).toBeVisible()
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('the header button and Cmd+\\ hide and show the sidebar; the panel takes its width', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const toggle = page.locator('[data-region="chat"] header button')
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      // The tooltip is the approved dictionary text alone, the same as the accessible label.
      const label = await toggle.getAttribute('aria-label')
      expect(label).toBeTruthy()
      await expect(toggle).toHaveAttribute('title', label ?? '')

      await toggle.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect.poll(async () => (await box(page, 'sidebar')).width).toBe(0)
      expect((await box(page, 'chat')).width).toBe(520)
      await expect.poll(async () => (await box(page, 'panel')).width).toBe(992)
      await expect(page.locator('[data-region="sidebar"]')).toHaveAttribute('inert', '')

      await page.keyboard.press('Meta+Backslash')
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await expect.poll(async () => (await box(page, 'sidebar')).width).toBe(232)
      await expect.poll(async () => (await box(page, 'panel')).width).toBe(760)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
