import { describe, expect, it, vi } from 'vitest'
import { createAgentStore } from './agent/store'
import { createI18n } from './i18n'
import en from './i18n/en.json'
import ru from './i18n/ru.json'
import { notifyWaits } from './notify'

const t = (await createI18n('en')).t
const ID = '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f'
const lock = {
  question: 'What kind of lock?',
  header: 'Lock',
  options: [
    { label: 'Hasp', description: 'A metal hasp' },
    { label: 'None', description: 'No lock' }
  ],
  multiSelect: false
}

function setup(focused = false) {
  const store = createAgentStore()
  const show = vi.fn()
  const window = { focused }
  const stop = notifyWaits(
    store,
    () => t,
    show,
    () => window.focused
  )
  return { store, show, window, stop }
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

  it('stays quiet while the window has focus, and after unsubscribing', () => {
    const { store, show, window, stop } = setup(true)
    store.getState().apply({ type: 'question', id: ID, questions: [lock] })
    window.focused = false
    stop()
    store.getState().apply({ type: 'prompt', id: ID, prompt: 'A chest', assumptions: '' })
    expect(show).not.toHaveBeenCalled()
  })

  it('has the texts in both languages', () => {
    expect(Object.keys(ru.notify)).toEqual(Object.keys(en.notify))
  })
})
