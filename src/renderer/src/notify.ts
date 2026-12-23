// macOS notifications while the window is in the background (12.2): the agent waits for the owner.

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
 * Shows a system notification for each new wait while the window has no focus; a click brings
 * the window forward. Returns the unsubscribe function.
 */
export function notifyWaits(
  store: AgentStore,
  t: () => TFunction,
  show: (notice: WaitNotice) => void,
  focused: () => boolean
): () => void {
  return store.subscribe((next, prev) => {
    if (focused()) return
    const notice = waitNotice(prev, next, t())
    if (notice) show(notice)
  })
}
