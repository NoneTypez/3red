import { describe, expect, it, vi } from 'vitest'
import type { AgentEvent } from '../../shared/ipc'
import type { FormatResult } from './format'
import { createPromptGate } from './gate'

const ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'

/** A gate whose formatter waits until the test resolves it. */
function setup() {
  const events: AgentEvent[] = []
  const run = vi.fn<(text: string) => void>()
  let finish: (result: FormatResult) => void = () => {}
  let signal: AbortSignal | undefined
  const format = vi.fn((_raw: string, s: AbortSignal) => {
    signal = s
    return new Promise<FormatResult>((resolve) => {
      finish = resolve
    })
  })
  const gate = createPromptGate({
    format,
    run,
    emit: (event) => events.push(event),
    newId: () => ID
  })
  return {
    gate,
    events,
    run,
    format,
    finish: async (result: FormatResult) => {
      finish(result)
      await Promise.resolve()
      await Promise.resolve()
    },
    signal: () => signal
  }
}

const prompt: FormatResult = {
  kind: 'prompt',
  prompt: '## Goal\nA chest',
  assumptions: 'Assumptions: 1 m'
}
const card = { type: 'prompt', id: ID, prompt: '## Goal\nA chest', assumptions: 'Assumptions: 1 m' }

describe('createPromptGate (6.2)', () => {
  it('formats the request and shows the card', async () => {
    const t = setup()
    t.gate.submit('make a chest')
    expect(t.format).toHaveBeenCalledWith('make a chest', expect.any(AbortSignal))
    expect(t.events).toEqual([{ type: 'status', status: 'formatting' }])
    await t.finish(prompt)
    expect(t.events.slice(1)).toEqual([card, { type: 'status', status: 'confirm' }])
    expect(t.gate.pending()).toEqual(card)
    expect(t.run).not.toHaveBeenCalled()
  })

  it('puts a reply without a prompt into the chat and does not run', async () => {
    const t = setup()
    t.gate.submit('hi')
    await t.finish({ kind: 'noPrompt', text: 'What should the chest look like?' })
    expect(t.events.slice(1)).toEqual([
      { type: 'text', text: 'What should the chest look like?' },
      { type: 'status', status: 'idle' }
    ])
    expect(t.gate.pending()).toBeNull()
    expect(t.run).not.toHaveBeenCalled()
  })

  it('reports a formatting error and never sends the raw text', async () => {
    const t = setup()
    t.gate.submit('hi')
    await t.finish({ kind: 'error', message: 'Not logged in' })
    expect(t.events.slice(1)).toEqual([
      { type: 'error', message: 'Not logged in' },
      { type: 'status', status: 'idle' }
    ])
    expect(t.run).not.toHaveBeenCalled()
  })

  it('reports an empty prompt as an error and shows no card', async () => {
    const t = setup()
    t.gate.submit('hi')
    await t.finish({ kind: 'prompt', prompt: '  \n', assumptions: '' })
    expect(t.events.at(-2)).toMatchObject({ type: 'error' })
    expect(t.events.at(-1)).toEqual({ type: 'status', status: 'idle' })
    expect(t.gate.pending()).toBeNull()
  })

  it('reports a prompt too long for the card as an error', async () => {
    const t = setup()
    t.gate.submit('hi')
    await t.finish({ kind: 'prompt', prompt: 'a'.repeat(20_001), assumptions: '' })
    expect(t.events.at(-2)).toMatchObject({ type: 'error' })
    expect(t.events.at(-1)).toEqual({ type: 'status', status: 'idle' })
    expect(t.gate.pending()).toBeNull()
  })

  it('runs the confirmed text once and drops the card', async () => {
    const t = setup()
    t.gate.submit('make a chest')
    await t.finish(prompt)
    t.gate.confirm({ id: ID, text: '## Goal\nA chest, lid open' })
    t.gate.confirm({ id: ID, text: '## Goal\nA chest, lid open' })
    expect(t.run).toHaveBeenCalledTimes(1)
    expect(t.run).toHaveBeenCalledWith('## Goal\nA chest, lid open')
    expect(t.gate.pending()).toBeNull()
  })

  it('ignores a malformed confirm, a wrong id and a confirm without a card', async () => {
    const t = setup()
    t.gate.confirm({ id: ID, text: 'go' })
    t.gate.submit('make a chest')
    await t.finish(prompt)
    t.gate.confirm({ id: ID, text: ' ' })
    t.gate.confirm({ id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f', text: 'go' })
    t.gate.confirm('go')
    expect(t.run).not.toHaveBeenCalled()
    expect(t.gate.pending()).toEqual(card)
  })

  it('cancels the formatting: aborts it and drops its late result', async () => {
    const t = setup()
    t.gate.submit('make a chest')
    expect(t.gate.cancel()).toBe(true)
    expect(t.signal()?.aborted).toBe(true)
    expect(t.events.at(-1)).toEqual({ type: 'status', status: 'idle' })
    const count = t.events.length
    await t.finish(prompt)
    expect(t.events).toHaveLength(count)
    expect(t.gate.pending()).toBeNull()
  })

  it('cancels a waiting card', async () => {
    const t = setup()
    t.gate.submit('make a chest')
    await t.finish(prompt)
    expect(t.gate.cancel()).toBe(true)
    expect(t.gate.pending()).toBeNull()
    expect(t.events.at(-1)).toEqual({ type: 'status', status: 'idle' })
    t.gate.confirm({ id: ID, text: 'go' })
    expect(t.run).not.toHaveBeenCalled()
  })

  it('has nothing to cancel when idle', () => {
    const t = setup()
    expect(t.gate.cancel()).toBe(false)
    expect(t.events).toEqual([])
  })

  it('refuses a second request while one is formatting or waiting', async () => {
    const t = setup()
    t.gate.submit('one')
    expect(() => t.gate.submit('two')).toThrow()
    await t.finish(prompt)
    expect(() => t.gate.submit('two')).toThrow()
    expect(t.format).toHaveBeenCalledTimes(1)
  })
})
