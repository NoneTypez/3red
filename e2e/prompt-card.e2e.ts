import { expect, test } from '@playwright/test'
import en from '../src/renderer/src/i18n/en.json' with { type: 'json' }
import ru from '../src/renderer/src/i18n/ru.json' with { type: 'json' }
import { freshUserData, launchApp, removeUserData, send } from './app'

// The prompt card (6.2): the formatted prompt waits in the chat for Confirm or an edit.

// The UI language follows the system: accept either dictionary's text.
const either = (pick: (d: typeof en) => string) => new RegExp(`^(${pick(en)}|${pick(ru)})$`)

test('the prompt card shows the prompt, edits it and dims once confirmed', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const status = page.locator('[data-card="status"]')
      await expect(status.locator('[data-status="idle"]')).toBeVisible()
      await send(app, [{ type: 'status', status: 'formatting' }])
      await expect(status.locator('[data-status="formatting"]')).toBeVisible()
      await expect(page.getByText(either((d) => d.chat.preparing))).toBeVisible()

      await send(app, [
        {
          type: 'prompt',
          id: '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d',
          prompt: '## Goal\n\nA low-poly **chest**.',
          assumptions: 'Assumptions: about 1 m wide.'
        },
        { type: 'status', status: 'confirm' }
      ])
      const card = page.locator('[data-prompt-card]')
      await expect(card.getByText('chest')).toBeVisible()
      await expect(card.getByText('Assumptions: about 1 m wide.')).toBeVisible()
      await expect(status.locator('[data-status="confirm"]')).toHaveText(
        either((d) => d.status.confirm)
      )

      await card.getByRole('button', { name: either((d) => d.prompt.edit) }).click()
      const editor = card.locator('textarea')
      await expect(editor).toHaveValue('## Goal\n\nA low-poly **chest**.')
      await editor.fill('  ')
      const run = card.getByRole('button', { name: either((d) => d.prompt.runEdited) })
      await expect(run).toBeDisabled()
      await card.getByRole('button', { name: either((d) => d.prompt.cancelEdit) }).click()
      await expect(editor).toHaveCount(0)

      await card.getByRole('button', { name: either((d) => d.prompt.edit) }).click()
      await editor.fill('## Goal\n\nA chest, lid open.')
      await run.click()
      // Confirmed: dimmed, no buttons (main has no such card here, so no run starts).
      await expect(card.getByRole('button')).toHaveCount(0)
      await expect(card).toHaveClass(/opacity-60/)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
