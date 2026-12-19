import { describe, expect, it } from 'vitest'
import { LANGUAGE_KEY, loadLanguage, saveLanguage } from './language'

/** An in-memory stand-in for window.localStorage. */
function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
    values
  }
}

describe('loadLanguage', () => {
  it('follows the system until the owner picks a language', () => {
    expect(loadLanguage(memoryStorage(), 'ru-RU')).toBe('ru')
    expect(loadLanguage(memoryStorage(), 'en-US')).toBe('en')
  })

  it('keeps the picked language over the system one', () => {
    expect(loadLanguage(memoryStorage({ [LANGUAGE_KEY]: 'en' }), 'ru-RU')).toBe('en')
    expect(loadLanguage(memoryStorage({ [LANGUAGE_KEY]: 'ru' }), 'en-US')).toBe('ru')
  })

  it('ignores a stored value that is not a known language', () => {
    expect(loadLanguage(memoryStorage({ [LANGUAGE_KEY]: 'de' }), 'ru-RU')).toBe('ru')
  })

  it('falls back to the system language when storage cannot be read', () => {
    const broken = {
      getItem: () => {
        throw new Error('storage is off')
      }
    }
    expect(loadLanguage(broken, 'ru')).toBe('ru')
  })
})

describe('saveLanguage', () => {
  it('stores the picked language for the next start', () => {
    const storage = memoryStorage()
    saveLanguage(storage, 'ru')
    expect(storage.values.get(LANGUAGE_KEY)).toBe('ru')
    expect(loadLanguage(storage, 'en-US')).toBe('ru')
  })

  it('does not throw when storage cannot be written', () => {
    const broken = {
      setItem: () => {
        throw new Error('quota')
      }
    }
    expect(() => saveLanguage(broken, 'en')).not.toThrow()
  })
})
