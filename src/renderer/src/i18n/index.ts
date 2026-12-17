import i18next, { type i18n } from 'i18next'
import en from './en.json'
import ru from './ru.json'

export type Language = 'en' | 'ru'

/** Russian when the system language is Russian, English otherwise (owner's choice, 2026-12-17). */
export function pickLanguage(systemLanguage: string | undefined): Language {
  return systemLanguage?.toLowerCase().startsWith('ru') ? 'ru' : 'en'
}

/** A ready i18next instance with the EN and RU dictionaries; English fills any missing key. */
export async function createI18n(language: Language): Promise<i18n> {
  const instance = i18next.createInstance()
  await instance.init({
    lng: language,
    fallbackLng: 'en',
    resources: { en: { translation: en }, ru: { translation: ru } },
    interpolation: { escapeValue: false }
  })
  return instance
}
