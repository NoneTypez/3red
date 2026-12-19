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

/** Plural suffixes i18next adds to a key, one per Intl.PluralRules category. */
const PLURAL = /_(zero|one|two|few|many|other)$/

/** Keys with any plural suffix removed: the keys the app code asks for. */
function baseKeys(dictionary: object): string[] {
  return [...new Set(keys(dictionary).map((key) => key.replace(PLURAL, '')))].sort()
}

describe('dictionaries', () => {
  it('have the same keys in EN and RU, plural forms aside', () => {
    expect(baseKeys(ru)).toEqual(baseKeys(en))
  })

  it('give every plural key exactly the forms its language needs', () => {
    for (const [language, dictionary] of [
      ['en', en],
      ['ru', ru]
    ] as const) {
      const needed = [...new Intl.PluralRules(language).resolvedOptions().pluralCategories].sort()
      const plural = keys(dictionary).filter((key) => PLURAL.test(key))
      const bases = new Set(plural.map((key) => key.replace(PLURAL, '')))
      expect(bases.size, language).toBeGreaterThan(0)
      for (const base of bases) {
        const forms = plural
          .filter((key) => key.replace(PLURAL, '') === base)
          .map((key) => key.slice(base.length + 1))
          .sort()
        expect(forms, `${language}: ${base}`).toEqual(needed)
      }
    }
  })

  it('use the same placeholders in every form of a key in EN and RU', () => {
    /** Placeholder names of every leaf key, plural forms kept apart. */
    const placeholders = (dictionary: object) =>
      keys(dictionary).map((key) => {
        const text = key
          .split('.')
          .reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], dictionary)
        const names = [...String(text).matchAll(/{{(\w+)}}/g)].map((match) => match[1])
        return { key, base: key.replace(PLURAL, ''), names: [...new Set(names)].sort() }
      })
    // The reference per key is the set the English forms use; every form of both languages must match it.
    const reference = new Map<string, string[]>()
    for (const { base, names } of placeholders(en)) {
      reference.set(base, [...new Set([...(reference.get(base) ?? []), ...names])].sort())
    }
    for (const [language, dictionary] of [
      ['en', en],
      ['ru', ru]
    ] as const) {
      for (const { key, base, names } of placeholders(dictionary)) {
        expect(names, `${language}: ${key}`).toEqual(reference.get(base))
      }
    }
  })

  it('resolve every key in both languages to a non-empty text', async () => {
    for (const [language, dictionary] of [
      ['en', en],
      ['ru', ru]
    ] as const) {
      const i18n = await createI18n(language)
      for (const key of keys(dictionary)) {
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
    expect(english.t('chat.empty.title')).toBe('What should the agent build?')
    expect(english.t('status.waiting')).toBe('Waiting for your answer')
    const russian = await createI18n('ru')
    expect(russian.t('chat.send')).toBe(ru.chat.send)
    expect(russian.t('status.stopped')).toBe(ru.status.stopped)
    expect(russian.t('chat.stop')).toBe(ru.chat.stop)
  })

  it('fill in placeholders', async () => {
    const english = await createI18n('en')
    expect(english.t('chat.stoppedAt', { time: '0:41' })).toBe(
      'You stopped the run at 0:41. The scene is kept as it is.'
    )
    expect(
      english.t('chat.failedAt', { time: '0:41', reason: english.t('chat.errors.sceneTool') })
    ).toBe(
      'The run failed at 0:41: a scene tool returned an error. The scene is kept. Send a message to try again.'
    )
    expect(english.t('status.used', { percent: 38 })).toBe('38% used')
    expect(english.t('subagents.summary', { count: 1, queued: 1 })).toBe('1 running, 1 queued')
    const russian = await createI18n('ru')
    expect(russian.t('status.resets', { time: '18:00' })).toBe(
      ru.status.resets.replace('{{time}}', '18:00')
    )
  })

  it('pick the plural form by count', async () => {
    const english = await createI18n('en')
    expect(english.t('scene.title', { count: 1 })).toBe('Scene · 1 object')
    expect(english.t('scene.title', { count: 5 })).toBe('Scene · 5 objects')
    expect(english.t('feed.steps', { count: 1 })).toBe('1 step')
    expect(english.t('feed.steps', { count: 8 })).toBe('8 steps')
    const russian = await createI18n('ru')
    const form = (template: string, count: number) => template.replace('{{count}}', String(count))
    for (const [count, template] of [
      [1, ru.scene.title_one],
      [21, ru.scene.title_one],
      [3, ru.scene.title_few],
      [5, ru.scene.title_many],
      [11, ru.scene.title_many]
    ] as const) {
      expect(russian.t('scene.title', { count }), `ru ${count}`).toBe(form(template, count))
    }
    expect(russian.t('feed.steps', { count: 2 })).toBe(form(ru.feed.steps_few, 2))
    expect(russian.t('subagents.summary', { count: 2, queued: 0 })).toBe(
      form(ru.subagents.summary_few, 2).replace('{{queued}}', '0')
    )
    expect(ru.subagents.summary_few).not.toBe(ru.subagents.summary_one)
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
