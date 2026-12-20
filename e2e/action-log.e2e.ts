import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import type { Conversation, LogEntry } from '../src/shared/conversation'
import { freshUserData, launchApp, removeUserData } from './app'

const ID = '00000000-0000-4000-8000-00000000000c'
const AT = '2026-12-20T10:00:00.000Z'

const crate: Conversation = {
  version: 1,
  id: ID,
  title: 'Crate',
  createdAt: AT,
  updatedAt: AT,
  messages: [{ role: 'user', text: 'Crate', at: AT }],
  scene: {
    objects: [
      {
        id: 'box-1',
        name: 'Crate',
        geometry: { kind: 'box', width: 1, height: 1, depth: 1 },
        position: [0, 0.5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        color: '#8a9a5b'
      }
    ]
  }
}

const log: LogEntry[] = [
  {
    kind: 'tool',
    after: 1,
    runMs: 1200,
    name: 'mcp__scene__add_primitive',
    target: 'Crate',
    shape: 'box'
  },
  { kind: 'stopped', after: 1, runMs: 3000 }
]

/** A conversation and its action log as the app writes them: `<id>.json` and `<id>.jsonl`. */
function seed(userData: string): void {
  const dir = join(userData, 'conversations')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${ID}.json`), JSON.stringify(crate))
  writeFileSync(join(dir, `${ID}.jsonl`), log.map((entry) => `${JSON.stringify(entry)}\n`).join(''))
}

async function expectRestoredFeed(page: Page): Promise<void> {
  const rows = page.locator('[data-card="feed"] li[data-row]')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toHaveAttribute('data-row', 'tool')
  await expect(rows.nth(0)).toContainText('Crate')
  await expect(rows.nth(1)).toHaveAttribute('data-row', 'stopped')
}

test('the action feed is restored from the saved log, again after a restart', async () => {
  const userData = freshUserData()
  try {
    seed(userData)
    for (let launch = 0; launch < 2; launch++) {
      const { app, page } = await launchApp(userData)
      try {
        await expectRestoredFeed(page)
      } finally {
        await app.close()
      }
    }
  } finally {
    removeUserData(userData)
  }
})
