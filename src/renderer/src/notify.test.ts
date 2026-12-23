import { describe, expect, it, vi } from 'vitest'
import { createAgentStore } from './agent/store'
import { createI18n } from './i18n'
import en from './i18n/en.json'
import ru from './i18n/ru.json'
import { notifyWaits } from './notify'

const t = (await createI18n('en')).t
const ID = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
const CARD = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
const lock = {
  question: 'What kind of lock?',
  header: 'Lock',
  options: [
    { label: 'Hasp', description: 'A metal hasp' },
    { label: 'None', description: 'No lock' }
  ],
  multiSelect: false
}

function setup() {
  const store = createAgentStore()
  const show = vi.fn()
  const stop = notifyWaits(store, () => t, show)
  return { store, show, stop }
}

describe('wait notifications (12.2)', () => {
  it('tells of a new question with its text, once', () => {
    const { store, show } = setup()
    store.getState().apply({ type: 'question', id: ID, questions: [lock] })
    store.getState().apply({ type: 'status', status: 'waiting' })
    expect(show).toHaveBeenCalledOnce()
    expect(show).toHaveBeenCalledWith({ title: en.notify.ask, body: 'What kind of lock?' })
  })

  it('tells of a new prompt card, once', () => {
    const { store, show } = setup()
    store.getState().apply({ type: 'prompt', id: ID, prompt: 'A chest', assumptions: '' })
    store.getState().apply({ type: 'status', status: 'confirm' })
    expect(show).toHaveBeenCalledOnce()
    expect(show).toHaveBeenCalledWith({ title: en.notify.prompt, body: en.notify.promptBody })
  })

  it('tells of a byte-prompt question, then of the prompt card after it (6.3)', () => {
    const { store, show } = setup()
    const apply = store.getState().apply
    apply({ type: 'status', status: 'formatting' })
    apply({ type: 'question', id: ID, questions: [lock] })
    apply({ type: 'status', status: 'waiting' })
    apply({ type: 'status', status: 'formatting' })
    apply({ type: 'prompt', id: CARD, prompt: 'A chest', assumptions: '' })
    apply({ type: 'status', status: 'confirm' })
    expect(show.mock.calls.map(([notice]) => notice.title)).toEqual([
      en.notify.ask,
      en.notify.prompt
    ])
  })

  it('does not tell again of a question that comes back unanswered', async () => {
    const { store, show } = setup()
    store.getState().apply({ type: 'question', id: ID, questions: [lock] })
    store.getState().apply({ type: 'status', status: 'waiting' })
    const failed = vi.fn(async () => {
      throw new Error('send failed')
    })
    store.getState().answerText('Hasp', failed)
    await vi.waitFor(() => expect(failed).toHaveBeenCalled())
    await vi.waitFor(() =>
      expect(store.getState().question).toMatchObject({ id: ID, answered: false })
    )
    // A reload resends the same question.
    store.getState().apply({ type: 'question', id: ID, questions: [lock] })
    expect(show).toHaveBeenCalledOnce()
  })

  it('stays quiet after unsubscribing', () => {
    const { store, show, stop } = setup()
    stop()
    store.getState().apply({ type: 'prompt', id: ID, prompt: 'A chest', assumptions: '' })
    expect(show).not.toHaveBeenCalled()
  })

  it('has the texts in both languages', () => {
    expect(Object.keys(ru.notify)).toEqual(Object.keys(en.notify))
  })
})
