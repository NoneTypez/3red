// The agent's questions to the owner (task 5.4): canUseTool asks here, the window shows the card and
// answers on IPC.answer. One question at a time; the run waits in `waiting` until the answer comes.

import { randomUUID } from 'node:crypto'
import {
  type AgentEvent,
  type AgentQuestion,
  type AgentStatus,
  answerSchema
} from '../../shared/ipc'

type QuestionEvent = Extract<AgentEvent, { type: 'question' }>

interface Pending {
  event: QuestionEvent
  resume: AgentStatus
  resolve(answers: string[]): void
  reject(error: Error): void
}

export function createQuestions({
  emit,
  newId = randomUUID
}: {
  emit(event: AgentEvent): void
  newId?: () => string
}) {
  let pending: Pending | null = null

  const settle = () => {
    const current = pending
    pending = null
    return current
  }

  return {
    /**
     * Shows the questions and waits for one answer per question; rejects on abort or cancel().
     * `resume` is the status after the answer: byte-prompt's questions go back to `formatting` (6.3).
     */
    ask(
      questions: AgentQuestion[],
      signal: AbortSignal,
      resume: AgentStatus = 'running'
    ): Promise<string[]> {
      if (signal.aborted) return Promise.reject(new Error('The question was cancelled'))
      if (pending) return Promise.reject(new Error('Another question is waiting for an answer'))
      return new Promise<string[]>((resolve, reject) => {
        const event: QuestionEvent = { type: 'question', id: newId(), questions }
        const onAbort = () => {
          if (pending?.event === event) settle()?.reject(new Error('The question was cancelled'))
        }
        signal.addEventListener('abort', onAbort, { once: true })
        pending = {
          event,
          resume,
          resolve: (answers) => {
            signal.removeEventListener('abort', onAbort)
            resolve(answers)
          },
          reject: (error) => {
            signal.removeEventListener('abort', onAbort)
            reject(error)
          }
        }
        emit(event)
        emit({ type: 'status', status: 'waiting' })
      })
    },
    /** The window's answer; malformed, unknown, late answers and a wrong count are ignored. */
    answer(payload: unknown): void {
      const parsed = answerSchema.safeParse(payload)
      if (!parsed.success || !pending) return
      const { id, answers } = parsed.data
      if (id !== pending.event.id || answers.length !== pending.event.questions.length) return
      const { resume } = pending
      settle()?.resolve(answers)
      emit({ type: 'status', status: resume })
    },
    /** The question to show again in a reloaded window, or null. */
    pending(): QuestionEvent | null {
      return pending?.event ?? null
    },
    /** The status after the pending question's answer, or null: a reload resends it first (6.3). */
    resume(): AgentStatus | null {
      return pending?.resume ?? null
    },
    /** Rejects the pending question (the owner stopped the run). */
    cancel(): void {
      settle()?.reject(new Error('The owner stopped the run'))
    }
  }
}

export type Questions = ReturnType<typeof createQuestions>
