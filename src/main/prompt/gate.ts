// The prompt card (task 6.2): every chat request is formatted by byte-prompt (ADR-007) and waits for
// the owner's confirm before the agent run starts. One request at a time, like the questions (5.4).

import { randomUUID } from 'node:crypto'
import { type AgentEvent, confirmPromptSchema, PROMPT_LENGTH } from '../../shared/ipc'
import type { FormatResult } from './format'

type PromptEvent = Extract<AgentEvent, { type: 'prompt' }>

export function createPromptGate({
  format,
  run,
  emit,
  newId = randomUUID
}: {
  format(raw: string, signal: AbortSignal): Promise<FormatResult>
  /** Starts the agent run with the confirmed text. */
  run(text: string): void
  emit(event: AgentEvent): void
  newId?: () => string
}) {
  // The formatting in progress, or null.
  let formatting: AbortController | null = null
  let card: PromptEvent | null = null

  const show = (result: FormatResult) => {
    const empty = result.kind === 'prompt' && result.prompt.trim() === ''
    if (result.kind === 'prompt' && !empty && result.prompt.length <= PROMPT_LENGTH) {
      card = {
        type: 'prompt',
        id: newId(),
        prompt: result.prompt,
        assumptions: result.assumptions.slice(0, PROMPT_LENGTH)
      }
      emit(card)
      emit({ type: 'status', status: 'confirm' })
      return
    }
    if (result.kind === 'noPrompt') emit({ type: 'text', text: result.text })
    else {
      const message =
        result.kind === 'error'
          ? result.message
          : empty
            ? 'The formatting returned an empty prompt.'
            : `The prompt is longer than ${PROMPT_LENGTH} characters.`
      emit({ type: 'error', message })
    }
    emit({ type: 'status', status: 'idle' })
  }

  return {
    /** Formats `raw` and shows the card; throws while another request is formatting or waiting. */
    submit(raw: string): void {
      if (formatting || card) throw new Error('Another request is waiting for its prompt.')
      const controller = new AbortController()
      formatting = controller
      emit({ type: 'status', status: 'formatting' })
      void format(raw, controller.signal).then((result) => {
        // A cancelled formatting has already reported `idle`.
        if (formatting !== controller) return
        formatting = null
        show(result)
      })
    },
    /** The window's confirm; malformed, unknown and late confirms are ignored. */
    confirm(payload: unknown): void {
      const parsed = confirmPromptSchema.safeParse(payload)
      if (!parsed.success || parsed.data.id !== card?.id) return
      card = null
      run(parsed.data.text)
    },
    /** Stops the formatting or drops the card; false when there is neither (Stop goes to the run). */
    cancel(): boolean {
      if (!formatting && !card) return false
      formatting?.abort()
      formatting = null
      card = null
      emit({ type: 'status', status: 'idle' })
      return true
    },
    /** The card to show again in a reloaded window, or null. */
    pending(): PromptEvent | null {
      return card
    }
  }
}

export type PromptGate = ReturnType<typeof createPromptGate>
