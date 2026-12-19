import type { i18n as I18n, TFunction } from 'i18next'
import type { Language } from './index'

const LANGUAGES: readonly Language[] = ['en', 'ru']

/**
 * EN | RU segment at the bottom of the sidebar: two toggle buttons (aria-pressed), each a Tab stop (owner's decision 2026-12-19, not in mockup B).
 * Each option shows its code and, as a tooltip, its own name from its own dictionary
 * (`language.name`: English, and the Russian endonym from ru.json).
 */
export function LanguageSwitch({
  i18n,
  t,
  language,
  onChange
}: {
  i18n: I18n
  t: TFunction
  language: Language
  onChange: (language: Language) => void
}) {
  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className="flex w-fit gap-xs rounded-control border border-hairline p-0.5"
    >
      {LANGUAGES.map((option) => {
        const checked = option === language
        return (
          <button
            key={option}
            type="button"
            aria-pressed={checked}
            lang={option}
            title={i18n.getFixedT(option)('language.name')}
            onClick={() => onChange(option)}
            className={`h-6 rounded-row px-sm text-label transition-colors duration-150 ease-[ease-out] motion-reduce:transition-none ${
              checked
                ? 'bg-surface-raised text-text'
                : 'cursor-pointer text-text-muted hover:text-text'
            }`}
          >
            {option.toUpperCase()}
          </button>
        )
      })}
    </div>
  )
}
