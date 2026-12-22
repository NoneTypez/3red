import type { TFunction } from 'i18next'
import { useEffect, useState } from 'react'
import { AskIcon, CheckIcon } from '../ui/Icon'
import { Markdown } from './Markdown'

/** Mockup B `.act`: the chat's button shape; `send` is the indigo fill, `ghost` the surface one. */
const buttonClasses =
  'flex h-8.5 flex-none items-center gap-sm rounded-control border px-3.5 text-body font-medium enabled:cursor-pointer transition-colors duration-150 ease-[ease-out] motion-reduce:transition-none'
const sendClasses =
  'border-indigo bg-indigo text-indigo-ink enabled:hover:bg-indigo-hover disabled:cursor-not-allowed disabled:border-hairline disabled:bg-transparent disabled:font-normal disabled:text-text-muted'
const ghostClasses = 'border-hairline bg-surface enabled:hover:bg-surface-raised'

/** What a key press does on the open card: Enter confirms outside fields, Cmd+Enter / Esc in the editor. */
export function promptCardKey(key: {
  key: string
  editing: boolean
  inField: boolean
  modified: boolean
}): 'confirm' | 'run' | 'cancel' | null {
  if (key.editing) {
    if (key.key === 'Escape') return 'cancel'
    return key.key === 'Enter' && key.modified ? 'run' : null
  }
  return key.key === 'Enter' && !key.inField && !key.modified ? 'confirm' : null
}

/**
 * The formatted prompt before the run (6.2, mockup B `.pcard`): Confirm runs it as is, Edit opens the
 * raw text; a confirmed card stays dimmed without buttons.
 */
export function PromptCard({
  t,
  prompt,
  assumptions,
  confirmed,
  onConfirm
}: {
  t: TFunction
  prompt: string
  assumptions: string
  confirmed: boolean
  onConfirm: (text: string) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const editing = draft !== null && !confirmed

  useEffect(() => {
    if (confirmed) return
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const action = promptCardKey({
        key: event.key,
        editing,
        // A focused button or link handles Enter itself.
        inField: target?.closest('input, textarea, button, a, [contenteditable="true"]') != null,
        modified: event.metaKey || event.ctrlKey
      })
      if (action === null || event.isComposing) return
      if (action === 'run' && !draft?.trim()) return
      event.preventDefault()
      if (action === 'cancel') setDraft(null)
      else onConfirm(action === 'run' ? (draft ?? prompt) : prompt)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [confirmed, editing, draft, prompt, onConfirm])

  return (
    <PromptCardView
      t={t}
      prompt={prompt}
      assumptions={assumptions}
      confirmed={confirmed}
      draft={editing ? draft : null}
      onDraft={setDraft}
      onConfirm={onConfirm}
    />
  )
}

/** The card for a given state; `draft` is the editor's text, null when not editing. */
export function PromptCardView({
  t,
  prompt,
  assumptions,
  confirmed,
  draft,
  onDraft,
  onConfirm
}: {
  t: TFunction
  prompt: string
  assumptions: string
  confirmed: boolean
  draft: string | null
  onDraft: (draft: string | null) => void
  onConfirm: (text: string) => void
}) {
  return (
    <div
      data-prompt-card
      className={`flex min-w-0 flex-1 flex-col rounded-card border border-amber/55 bg-amber/7 ${
        confirmed ? 'opacity-60' : ''
      }`}
    >
      <div className="flex items-center gap-sm px-3.5 pt-3 pb-2.5 font-semibold">
        <AskIcon className="text-amber" />
        {t('prompt.title')}
        <span className="ml-auto text-label font-normal text-text-muted">
          {t('prompt.subtitle')}
        </span>
      </div>
      {draft === null ? (
        <div className="mx-3.5 flex max-h-82.5 flex-col gap-sm overflow-y-auto rounded-control border border-hairline bg-ground px-3.5 py-3 text-body-small">
          <Markdown text={prompt} />
        </div>
      ) : (
        <textarea
          // biome-ignore lint/a11y/noAutofocus: the owner asked to edit; the text is what they edit
          autoFocus
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          aria-label={t('prompt.title')}
          className="mx-3.5 block h-82.5 resize-none rounded-control border border-indigo bg-ground px-3.5 py-3 font-mono text-[12.5px] leading-[1.55] text-text outline-none"
        />
      )}
      {draft === null && assumptions && (
        <p className="px-3.5 pt-2.5 text-label font-normal text-text-muted">{assumptions}</p>
      )}
      {!confirmed && (
        <div className="flex items-center gap-sm px-3.5 pt-3 pb-3.5">
          {draft === null ? (
            <>
              <button
                key="confirm"
                type="button"
                onClick={() => onConfirm(prompt)}
                className={`${buttonClasses} ${sendClasses}`}
              >
                <CheckIcon />
                {t('prompt.confirm')}
              </button>
              <button
                key="edit"
                type="button"
                onClick={() => onDraft(prompt)}
                className={`${buttonClasses} ${ghostClasses}`}
              >
                {t('prompt.edit')}
              </button>
            </>
          ) : (
            <>
              <button
                key="run"
                type="button"
                disabled={!draft.trim()}
                onClick={() => onConfirm(draft)}
                className={`${buttonClasses} ${sendClasses}`}
              >
                {t('prompt.runEdited')}
              </button>
              <button
                key="cancel"
                type="button"
                onClick={() => onDraft(null)}
                className={`${buttonClasses} ${ghostClasses}`}
              >
                {t('prompt.cancelEdit')}
              </button>
            </>
          )}
          <span className="ml-auto text-label font-normal text-text-muted">
            {t(draft === null ? 'prompt.enterHint' : 'prompt.cmdEnterHint')}
          </span>
        </div>
      )}
    </div>
  )
}
