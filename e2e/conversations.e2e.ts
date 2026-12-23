import { mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import en from '../src/renderer/src/i18n/en.json' with { type: 'json' }
import ru from '../src/renderer/src/i18n/ru.json' with { type: 'json' }
import type { Conversation } from '../src/shared/conversation'
import { freshUserData, launchApp, removeUserData } from './app'

const OLDER = '00000000-0000-4000-8000-00000000000a'
const LATEST = '00000000-0000-4000-8000-00000000000b'

function conversation(id: string, title: string, updatedAt: string, reply: string): Conversation {
  return {
    version: 1,
    id,
    title,
    createdAt: updatedAt,
    updatedAt,
    messages: [
      { role: 'user', text: title, at: updatedAt },
      { role: 'assistant', text: reply, at: updatedAt }
    ],
    scene: { objects: [] }
  }
}

/** Stored conversations as the app writes them: `<userData>/conversations/<id>.json`. */
function seed(userData: string): void {
  const dir = join(userData, 'conversations')
  mkdirSync(dir, { recursive: true })
  for (const item of [
    conversation(OLDER, 'Stone well', '2026-12-18T10:00:00.000Z', 'Built the well.'),
    conversation(LATEST, 'Wooden chest', '2026-12-19T10:00:00.000Z', 'Built the chest.')
  ]) {
    writeFileSync(join(dir, `${item.id}.json`), JSON.stringify(item))
  }
}

async function newChatText(page: Page): Promise<string> {
  const lang = await page.evaluate(() => document.documentElement.lang)
  return (lang === 'ru' ? ru : en).sidebar.newChat
}

const title = (page: Page) => page.locator('[data-region="chat"] header h1')
// The row's open button; the delete button (12.1) follows it.
const rows = (page: Page) => page.locator('[data-region="sidebar"] nav li > button:first-child')
const feed = (page: Page) => page.getByRole('log')

test('stored conversations are listed, open, switch, and survive a restart', async () => {
  const userData = freshUserData()
  try {
    seed(userData)
    const first = await launchApp(userData)
    try {
      const { page } = first
      // Opens on the most recently updated conversation, listed first.
      await expect(title(page)).toHaveText('Wooden chest')
      await expect(rows(page)).toHaveText(['Wooden chest', 'Stone well'])
      await expect(rows(page).first()).toHaveAttribute('aria-current', 'page')
      await expect(feed(page).locator('p')).toHaveText(['Wooden chest', 'Built the chest.'])
      await expect(feed(page).locator('p[data-kind="user"]')).toHaveText('Wooden chest')

      await rows(page).nth(1).click()
      await expect(title(page)).toHaveText('Stone well')
      await expect(rows(page).nth(1)).toHaveAttribute('aria-current', 'page')
      await expect(rows(page).first()).not.toHaveAttribute('aria-current', 'page')
      await expect(feed(page).locator('p')).toHaveText(['Stone well', 'Built the well.'])

      // A new chat is empty and stays out of the list until its first message.
      const newChat = await newChatText(page)
      await page.getByRole('button', { name: newChat }).click()
      await expect(title(page)).toHaveText(newChat)
      await expect(feed(page).locator('p')).toHaveCount(0)
      await expect(rows(page)).toHaveCount(2)
      await expect(page.locator('[data-region="sidebar"] [aria-current]')).toHaveCount(0)
    } finally {
      await first.app.close()
    }

    // Nothing was written for the empty chat; the stored conversations are untouched.
    expect(readdirSync(join(userData, 'conversations')).sort()).toEqual([
      `${OLDER}.json`,
      `${LATEST}.json`
    ])

    const second = await launchApp(userData)
    try {
      await expect(title(second.page)).toHaveText('Wooden chest')
      await expect(rows(second.page)).toHaveText(['Wooden chest', 'Stone well'])
    } finally {
      await second.app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('a new install starts on an empty, unsaved New chat with no list', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      await expect(title(page)).toHaveText(await newChatText(page))
      await expect(rows(page)).toHaveCount(0)
      await expect(page.locator('[data-region="sidebar"] nav')).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('the window opens on a New chat and shows why when saved conversations cannot be read', async () => {
  const userData = freshUserData()
  try {
    // A file where the conversations folder should be: listing it fails with ENOTDIR.
    mkdirSync(userData, { recursive: true })
    writeFileSync(join(userData, 'conversations'), 'not a folder')
    const { app, page } = await launchApp(userData)
    try {
      await expect(title(page)).toHaveText(await newChatText(page))
      await expect(rows(page)).toHaveCount(0)
      await expect(feed(page).locator('p[data-kind="error"]')).toContainText(
        'Could not read the saved conversations'
      )
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
