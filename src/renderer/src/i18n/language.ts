import { type Language, pickLanguage } from './index'

/** localStorage key of the language the owner picked in the sidebar. */
export const LANGUAGE_KEY = '3red.language'

const LANGUAGES: readonly Language[] = ['en', 'ru']

/**
 * The language to start in: the one the owner picked last, else the system language
 * (owner's decision 2026-12-19). Storage errors fall back to the system language.
 */
export function loadLanguage(
  storage: Pick<Storage, 'getItem'>,
  systemLanguage: string | undefined
): Language {
  try {
    const stored = storage.getItem(LANGUAGE_KEY)
    if (LANGUAGES.includes(stored as Language)) return stored as Language
  } catch {
    // Unreadable storage: use the system language.
  }
  return pickLanguage(systemLanguage)
}

/** Remembers the picked language for the next start; a failed write only loses the memory. */
export function saveLanguage(storage: Pick<Storage, 'setItem'>, language: Language): void {
  try {
    storage.setItem(LANGUAGE_KEY, language)
  } catch {
    // The switch still applies for this session.
  }
}
