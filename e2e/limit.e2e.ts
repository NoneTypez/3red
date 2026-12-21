import { expect, test } from '@playwright/test'
import en from '../src/renderer/src/i18n/en.json' with { type: 'json' }
import ru from '../src/renderer/src/i18n/ru.json' with { type: 'json' }
import { freshUserData, launchApp, removeUserData, send } from './app'

// A run the subscription limit refused (5.7): the chat line, the feed row and the closed composer,
// which opens by itself at the reset time.

// The UI language follows the system: accept either dictionary.
const either = (pick: (d: typeof en) => string) =>
  new RegExp([en, ru].map((d) => pick(d).split('{{time}}')[0]).join('|'))

test('a run refused by the limit closes the composer until the reset', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const form = page.locator('form')
      const textarea = form.locator('textarea')
      await textarea.fill('add a crate')
      await expect(form.locator('button[type="submit"]')).toBeEnabled()

      const resetsAt = Math.ceil(Date.now() / 1000) + 5
      await send(app, [
        { type: 'status', status: 'running' },
        { type: 'limit', status: 'rejected', resetsAt },
        { type: 'error', message: 'Limit reached' },
        { type: 'status', status: 'limit' }
      ])
      await expect(page.locator('[data-kind="limit"]')).toHaveText(
        either((d) => d.chat.limitReached)
      )
      await expect(page.locator('[data-kind="failed"]')).toHaveCount(0)
      await expect(page.locator('[data-card="feed"] [data-row="limit"]')).toBeVisible()
      await expect(textarea).toHaveAttribute('readonly', '')
      await expect(textarea).toHaveAttribute(
        'placeholder',
        either((d) => d.chat.closedPlaceholder)
      )
      await expect(form.getByText(either((d) => d.chat.opensAt))).toBeVisible()
      await expect(form.locator('button[type="submit"]')).toBeDisabled()

      // Opens at the reset, with the draft kept.
      await expect(textarea).not.toHaveAttribute('readonly', { timeout: 10_000 })
      await expect(textarea).toHaveValue('add a crate')
      await expect(form.locator('button[type="submit"]')).toBeEnabled()
      await expect(page.locator('[data-kind="limit"]')).toBeVisible()
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
