import { expect, test } from '@playwright/test'
import { freshUserData, launchApp, removeUserData } from './app'

test('Shift+Enter breaks the line in the composer and sends nothing', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const composer = page.locator('[data-region="chat"] textarea')
      await composer.fill('Make a chest')
      await composer.press('Shift+Enter')
      await composer.pressSequentially('with a lid')
      await expect(composer).toHaveValue('Make a chest\nwith a lid')
      await expect(page.locator('[data-kind="user"]')).toHaveCount(0)
      // Enter on a blank draft sends nothing either (a real send would start an agent run).
      await composer.fill('   ')
      await composer.press('Enter')
      await expect(page.locator('[data-kind="user"]')).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
