import type { ElectronApplication } from '@playwright/test'
import { expect, test } from '@playwright/test'
import en from '../src/renderer/src/i18n/en.json' with { type: 'json' }
import ru from '../src/renderer/src/i18n/ru.json' with { type: 'json' }
import { freshUserData, launchApp, removeUserData } from './app'

// Stop during a subagent (5.6): the status card, the Subagents tab and the feed all show the stop.

function send(app: ElectronApplication, events: unknown[]): Promise<void> {
  return app.evaluate(({ BrowserWindow }, events) => {
    for (const event of events)
      BrowserWindow.getAllWindows()[0]?.webContents.send('3red:agent:event', event)
  }, events)
}

// The UI language follows the system: accept either dictionary's "1 running".
const oneRunning = [en, ru].map((d) => d.subagents.running_one.replace('{{count}}', '1'))

test('a stop during a subagent shows Stopped in the status, the Subagents tab and the feed', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const status = page.locator('[data-card="status"]')
      const feed = page.locator('[data-card="feed"]')
      await expect(status.locator('[data-status="idle"]')).toBeVisible()
      await send(app, [
        { type: 'status', status: 'running' },
        { type: 'tool', name: 'Agent', toolUseId: 'toolu_agent' },
        {
          type: 'task',
          taskId: 'task_1',
          status: 'running',
          description: 'Build the lid',
          toolUseId: 'toolu_agent'
        },
        {
          type: 'tool',
          name: 'mcp__scene__add_primitive',
          target: 'Lid',
          shape: 'box',
          parentToolUseId: 'toolu_agent'
        }
      ])
      await feed.getByRole('tab').nth(1).click()
      const row = feed.locator('[data-subagent]')
      await expect(row.locator('[data-status="running"]')).toBeVisible()
      await expect(feed.getByText(new RegExp(oneRunning.join('|')))).toBeVisible()

      await send(app, [
        { type: 'task', taskId: 'task_1', status: 'stopped' },
        { type: 'status', status: 'stopped' }
      ])
      await expect(status.locator('[data-status="stopped"]')).toBeVisible()
      await expect(row.locator('[data-status="stopped"]')).toBeVisible()
      await expect(feed.getByText(new RegExp(oneRunning.join('|')))).toHaveCount(0)

      await feed.getByRole('tab').nth(0).click()
      await expect(feed.locator('[data-row="stopped"]')).toBeVisible()
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
