import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import en from '../src/renderer/src/i18n/en.json' with { type: 'json' }
import ru from '../src/renderer/src/i18n/ru.json' with { type: 'json' }
import type { Conversation } from '../src/shared/conversation'
import { freshUserData, launchApp, removeUserData } from './app'

// Reference images (8.1): a stored chat shows its images, the composer takes a pasted one.

const ID = '00000000-0000-4000-8000-00000000000c'
const FOUND = `${ID}.00000000-0000-4000-8000-0000000000d1.png`
const MISSING = `${ID}.00000000-0000-4000-8000-0000000000d2.png`
/** A 1x1 PNG. */
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

const either = (pick: (d: typeof en) => string) => new RegExp(`^(${pick(en)}|${pick(ru)})$`)

/** A chat with two image requests; the second one's file is gone. */
function seed(userData: string): void {
  const dir = join(userData, 'conversations')
  mkdirSync(dir, { recursive: true })
  const at = '2026-12-23T10:00:00.000Z'
  const chat: Conversation = {
    version: 1,
    id: ID,
    title: 'Like this',
    createdAt: at,
    updatedAt: at,
    messages: [
      { role: 'user', text: 'Like this', at, image: { file: FOUND, mediaType: 'image/png' } },
      { role: 'user', text: 'And this', at, image: { file: MISSING, mediaType: 'image/png' } }
    ],
    scene: { objects: [] }
  }
  writeFileSync(join(dir, `${ID}.json`), JSON.stringify(chat))
  writeFileSync(join(dir, FOUND), Buffer.from(PNG, 'base64'))
}

/** Pastes a file into the composer, as Cmd+V with a file on the clipboard does. */
function paste(page: Page, base64: string, type: string): Promise<void> {
  return page.locator('form textarea').evaluate(
    (field, { base64, type }) => {
      const data = new DataTransfer()
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      data.items.add(new File([bytes], 'pasted', { type }))
      field.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }))
    },
    { base64, type }
  )
}

test('a stored chat shows its reference images, or says one is missing', async () => {
  const userData = freshUserData()
  seed(userData)
  try {
    const { app, page } = await launchApp(userData)
    try {
      const shown = page.locator('[role="log"] img')
      await expect(shown).toHaveCount(1)
      await expect.poll(() => shown.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1)
      await expect(page.getByText(either((d) => d.chat.imageMissing))).toBeVisible()
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})

test('the composer takes a pasted image, removes it, and refuses a file that is not one', async () => {
  const userData = freshUserData()
  try {
    const { app, page } = await launchApp(userData)
    try {
      const form = page.locator('form')
      await paste(page, PNG, 'image/png')
      const preview = form.locator('img')
      await expect(preview).toHaveAttribute(
        'alt',
        either((d) => d.chat.imageAlt)
      )
      await form.getByRole('button', { name: either((d) => d.chat.removeImage) }).click()
      await expect(preview).toHaveCount(0)

      await paste(page, btoa('not an image'), 'image/png')
      await expect(page.getByText(either((d) => d.chat.imageRefused))).toBeVisible()
      await expect(preview).toHaveCount(0)
    } finally {
      await app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
