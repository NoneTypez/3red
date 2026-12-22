import { describe, expect, it } from 'vitest'
import type { AgentEvent, AgentQuestion } from '../../shared/ipc'
import { createQuestions } from './questions'

const ID = '9d0c2b1a-4e5f-4a6b-8c7d-0e1f2a3b4c5d'
const lock: AgentQuestion = {
  question: 'What kind of lock should the chest have?',
  header: 'Lock',
  options: [
    { label: 'Simple hasp', description: 'A metal strap' },
    { label: 'Padlock', description: 'A hanging lock' }
  ]
}

function setup() {
  const events: AgentEvent[] = []
  const questions = createQuestions({ emit: (event) => events.push(event), newId: () => ID })
  return { events, questions }
}

describe('createQuestions', () => {
  it('shows the question, waits, and resolves the answer', async () => {
    const { events, questions } = setup()
    const answer = questions.ask([lock], new AbortController().signal)
    expect(events).toEqual([
      { type: 'question', id: ID, questions: [lock] },
      { type: 'status', status: 'waiting' }
    ])
    expect(questions.pending()).toEqual({ type: 'question', id: ID, questions: [lock] })
    questions.answer({ id: ID, answers: ['Padlock'] })
    await expect(answer).resolves.toEqual(['Padlock'])
    expect(events.at(-1)).toEqual({ type: 'status', status: 'running' })
    expect(questions.pending()).toBeNull()
  })

  it("returns to the asker's status after the answer (byte-prompt goes back to formatting)", async () => {
    const { events, questions } = setup()
    const answer = questions.ask([lock], new AbortController().signal, 'formatting')
    expect(events.at(-1)).toEqual({ type: 'status', status: 'waiting' })
    questions.answer({ id: ID, answers: ['Padlock'] })
    await expect(answer).resolves.toEqual(['Padlock'])
    expect(events.at(-1)).toEqual({ type: 'status', status: 'formatting' })
    expect(questions.resume()).toBeNull()
  })

  it('tells a reload which status the pending question returns to', () => {
    const { questions } = setup()
    expect(questions.resume()).toBeNull()
    void questions.ask([lock], new AbortController().signal, 'formatting').catch(() => {})
    expect(questions.resume()).toBe('formatting')
  })

  it('ignores a malformed answer, an unknown id and a wrong answer count', () => {
    const { events, questions } = setup()
    void questions.ask([lock], new AbortController().signal)
    questions.answer({ id: ID })
    questions.answer({ id: '0b6f4c3e-8f1a-4d2b-9c5e-1a2b3c4d5e6f', answers: ['Padlock'] })
    questions.answer({ id: ID, answers: ['Padlock', 'Hasp'] })
    expect(events).toHaveLength(2)
    expect(questions.pending()).not.toBeNull()
  })

  it('rejects the pending ask when the SDK aborts it, and ignores a late answer', async () => {
    const { events, questions } = setup()
    const abort = new AbortController()
    const answer = questions.ask([lock], abort.signal)
    abort.abort()
    await expect(answer).rejects.toThrow()
    expect(questions.pending()).toBeNull()
    questions.answer({ id: ID, answers: ['Padlock'] })
    expect(events).toHaveLength(2)
  })

  it('cancel rejects the pending ask (stop)', async () => {
    const { questions } = setup()
    const answer = questions.ask([lock], new AbortController().signal)
    questions.cancel()
    await expect(answer).rejects.toThrow()
    expect(questions.pending()).toBeNull()
  })

  it('refuses a second question while one is pending', async () => {
    const { questions } = setup()
    void questions.ask([lock], new AbortController().signal)
    await expect(questions.ask([lock], new AbortController().signal)).rejects.toThrow()
  })

  it('rejects at once when the signal is already aborted', async () => {
    const { events, questions } = setup()
    await expect(questions.ask([lock], AbortSignal.abort())).rejects.toThrow()
    expect(events).toEqual([])
  })
})
