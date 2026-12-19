import { expect, test } from '@playwright/test'
import en from '../src/renderer/src/i18n/en.json' with { type: 'json' }
import ru from '../src/renderer/src/i18n/ru.json' with { type: 'json' }
import { freshUserData, launchApp, removeUserData } from './app'

const dictionaries = { en, ru } as const

test('the EN | RU switch changes every text at once and survives a restart', async () => {
  const userData = freshUserData()
  try {
    const first = await launchApp(userData)
    let other: 'en' | 'ru' = 'ru'
    try {
      const { page } = first
      const switcher = page.getByRole('group')
      const start = (await page.evaluate(() => document.documentElement.lang)) as 'en' | 'ru'
      other = start === 'en' ? 'ru' : 'en'
      await expect(switcher).toHaveAttribute('aria-label', dictionaries[start].language.label)

      await switcher.getByRole('button', { name: other.toUpperCase() }).click()

      // No reload: the same page now speaks the other language everywhere.
      const target = dictionaries[other]
      await expect(page.locator('html')).toHaveAttribute('lang', other)
      await expect(switcher).toHaveAttribute('aria-label', target.language.label)
      await expect(switcher.getByRole('button', { name: other.toUpperCase() })).toHaveAttribute(
        'aria-pressed',
        'true'
      )
      await expect(page.locator('[data-region="chat"] header button')).toHaveAttribute(
        'aria-label',
        target.sidebar.hide
      )
      await expect(page.locator('canvas')).toHaveAttribute('aria-label', target.scene.label)
      await expect(page.locator('[data-region="chat"] textarea')).toHaveAttribute(
        'placeholder',
        target.chat.placeholder
      )
      // Each option names itself in its own language.
      await expect(switcher.getByRole('button', { name: 'EN' })).toHaveAttribute(
        'title',
        en.language.name
      )
      await expect(switcher.getByRole('button', { name: 'RU' })).toHaveAttribute(
        'title',
        ru.language.name
      )
    } finally {
      await first.app.close()
    }

    const second = await launchApp(userData)
    try {
      await expect(second.page.locator('html')).toHaveAttribute('lang', other)
      await expect(second.page.getByRole('group')).toHaveAttribute(
        'aria-label',
        dictionaries[other].language.label
      )
    } finally {
      await second.app.close()
    }
  } finally {
    removeUserData(userData)
  }
})
