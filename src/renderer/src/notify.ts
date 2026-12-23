// The notices of the agent's waits (12.2): main shows them while the window has no focus.

import type { TFunction } from 'i18next'
import type { AgentState, AgentStore } from './agent/store'

export interface WaitNotice {
  title: string
  body: string
}

/** The notice for a wait that has just begun: a new agent question or a new prompt card. */
export function waitNotice(prev: AgentState, next: AgentState, t: TFunction): WaitNotice | null {
  const question = next.question
  if (question && !question.answered && question.id !== prev.question?.id) {
    return { title: t('notify.ask'), body: question.questions[0]?.question ?? '' }
  }
  const card = next.promptCard
  if (card && !card.confirmed && card.id !== prev.promptCard?.id) {
    return { title: t('notify.prompt'), body: t('notify.promptBody') }
  }
  return null
}

/**
 * Passes each new wait to `show`; main shows it only while the window has no focus (12.2).
 * Returns the unsubscribe function.
 */
export function notifyWaits(
  store: AgentStore,
  t: () => TFunction,
  show: (notice: WaitNotice) => void
): () => void {
  return store.subscribe((next, prev) => {
    const notice = waitNotice(prev, next, t())
    if (notice) show(notice)
  })
}
