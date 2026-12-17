import { describe, expect, it } from 'vitest'
import en from './en.json'
import { createI18n, pickLanguage } from './index'
import ru from './ru.json'

/** Every leaf key of a nested dictionary, dot-separated. */
function keys(dictionary: object, prefix = ''): string[] {
  return Object.entries(dictionary).flatMap(([key, value]) =>
    typeof value === 'object' && value !== null
      ? keys(value, `${prefix}${key}.`)
      : [`${prefix}${key}`]
  )
}

describe('dictionaries', () => {
  it('have the same keys in EN and RU', () => {
    expect(keys(ru).sort()).toEqual(keys(en).sort())
  })

  it('resolve every key in both languages to a non-empty text', async () => {
    for (const language of ['en', 'ru'] as const) {
      const i18n = await createI18n(language)
      for (const key of keys(en)) {
        const text = i18n.t(key)
        expect(text, `${language}: ${key}`).not.toBe(key)
        expect(text.trim(), `${language}: ${key}`).not.toBe('')
      }
    }
  })

  it('hold the approved texts', async () => {
    const english = await createI18n('en')
    expect(english.t('chat.send')).toBe('Send')
    expect(english.t('status.running')).toBe('Running')
    expect(english.t('chat.stop')).toBe('Stop')
    const russian = await createI18n('ru')
    expect(russian.t('chat.send')).toBe(ru.chat.send)
    expect(russian.t('status.stopped')).toBe(ru.status.stopped)
    expect(russian.t('chat.stop')).toBe(ru.chat.stop)
  })
})

describe('pickLanguage', () => {
  it('picks Russian for a Russian system language', () => {
    expect(pickLanguage('ru')).toBe('ru')
    expect(pickLanguage('ru-UA')).toBe('ru')
    expect(pickLanguage('RU-ru')).toBe('ru')
  })

  it('falls back to English for anything else', () => {
    expect(pickLanguage('en-US')).toBe('en')
    expect(pickLanguage('uk-UA')).toBe('en')
    expect(pickLanguage('')).toBe('en')
    expect(pickLanguage(undefined)).toBe('en')
  })
})
