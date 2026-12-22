import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createI18n } from '../i18n'
import en from '../i18n/en.json'
import { PromptCardView, promptCardKey } from './PromptCard'

const t = (await createI18n('en')).t
const noop = () => {}

function card(state: Partial<Parameters<typeof PromptCardView>[0]> = {}) {
  return renderToStaticMarkup(
    <PromptCardView
      t={t}
      prompt={'## Goal\n\nA **chest**'}
      assumptions="Assumptions: about 1 m wide."
      confirmed={false}
      draft={null}
      onDraft={noop}
      onConfirm={noop}
      {...state}
    />
  )
}

describe('prompt card (6.2)', () => {
  it('shows the prompt as markdown with its assumptions, Confirm and Edit', () => {
    const html = card()
    expect(html).toContain(en.prompt.title)
    expect(html).toContain(en.prompt.subtitle)
    expect(html).toContain('<p class="font-semibold">Goal</p>')
    expect(html).toContain('<strong>chest</strong>')
    expect(html).toContain('Assumptions: about 1 m wide.')
    expect(html).toContain(`${en.prompt.confirm}</button>`)
    expect(html).toContain(`>${en.prompt.edit}</button>`)
    expect(html).toContain(en.prompt.enterHint)
  })

  it('edits the raw text with Run with changes and Cancel', () => {
    const html = card({ draft: '## Goal\nA chest, lid open' })
    expect(html).toContain('<textarea')
    expect(html).toContain('## Goal\nA chest, lid open</textarea>')
    expect(html).not.toContain(en.prompt.confirm)
    expect(html).not.toContain('Assumptions')
    expect(html).toMatch(new RegExp(`<button type="button" class="[^"]*">${en.prompt.runEdited}`))
    expect(html).toContain(`>${en.prompt.cancelEdit}</button>`)
    expect(html).toContain(en.prompt.cmdEnterHint)
  })

  it('cannot run an emptied prompt', () => {
    expect(card({ draft: '  \n ' })).toMatch(
      new RegExp(`<button type="button" disabled="" class="[^"]*">${en.prompt.runEdited}`)
    )
  })

  it('dims a confirmed card and drops its buttons', () => {
    const html = card({ confirmed: true })
    expect(html).toContain('opacity-60')
    expect(html).not.toContain('<button')
    expect(html).not.toContain(en.prompt.enterHint)
  })

  it('maps keys: Enter confirms outside fields, Cmd+Enter runs and Esc cancels the edit', () => {
    const key = (k: string, editing: boolean, inField = false, modified = false) =>
      promptCardKey({ key: k, editing, inField, modified })
    expect(key('Enter', false)).toBe('confirm')
    expect(key('Enter', false, true)).toBeNull()
    expect(key('Enter', false, false, true)).toBeNull()
    expect(key('Enter', true, true)).toBeNull()
    expect(key('Enter', true, true, true)).toBe('run')
    expect(key('Escape', true, true)).toBe('cancel')
    expect(key('Escape', false)).toBeNull()
  })
})
