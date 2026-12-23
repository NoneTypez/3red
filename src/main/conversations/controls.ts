// Ties the open conversation to the agent (task 3.5): prompts and agent text become messages,
// scene changes become the conversation's scene, and switching waits for the run to end.

import type { PromptImage } from '../../shared/image'
import { type AgentEvent, inRun } from '../../shared/ipc'
import type { ConversationSession } from './session'

/** Stores what a conversation keeps of an agent event: text replies and the scene. */
export function recordAgentEvent(session: ConversationSession, event: AgentEvent): void {
  if (event.type === 'text') session.addMessage('assistant', event.text)
  else if (event.type === 'scene') session.setScene(event.scene)
}

export function createConversationControls(deps: {
  session: ConversationSession
  isRunning: () => boolean
  /** Starts a request: byte-prompt formats it, and the agent runs after the prompt card (6.2). */
  run: (prompt: string, image?: PromptImage) => void
  /** Milliseconds, for run times in the action log. */
  now: () => number
}) {
  const { session } = deps
  // A switch is in progress: it awaits saves and a load, so the open conversation is about to change.
  let switching = false
  // The conversation the latest run started in; its events are stored only there.
  let runConversationId: string | null = null
  // When the run's `running` status came, and its error messages so far: for the action log (4.9).
  let runStartedAt: number | null = null
  let runErrors: string[] = []
  // The reset time of the run's last limit event: a run the limit refused logs it (5.7).
  let runResetsAt: number | undefined

  /** Turns a run event into an action log entry: tool calls and how a stopped or failed run ended. */
  const log = (event: AgentEvent) => {
    if (event.type === 'status' && inRun(event.status)) {
      if (runStartedAt === null) {
        runStartedAt = deps.now()
        runErrors = []
        runResetsAt = undefined
      }
      return
    }
    if (runStartedAt === null) return
    const runMs = Math.max(0, Math.round(deps.now() - runStartedAt))
    if (event.type === 'tool') {
      const { type: _, toolUseId: __, parentToolUseId: ___, ...call } = event
      session.addLog({ kind: 'tool', runMs, ...call })
    } else if (event.type === 'error') {
      runErrors.push(event.message)
    } else if (event.type === 'limit') {
      runResetsAt = event.resetsAt
    } else if (event.type === 'status') {
      if (event.status === 'stopped') session.addLog({ kind: 'stopped', runMs })
      else if (event.status === 'limit' && runResetsAt !== undefined) {
        session.addLog({ kind: 'limit', runMs, resetsAt: runResetsAt })
      } else if (event.status === 'error' || event.status === 'limit') {
        session.addLog({ kind: 'failed', runMs, reason: runErrors.at(-1) ?? '' })
      }
      runStartedAt = null
      runErrors = []
    }
  }

  const switchTo = async (action: () => Promise<void>) => {
    if (deps.isRunning()) throw new Error('Wait for the agent run to end before switching chats.')
    if (switching) throw new Error('Another chat is still opening.')
    switching = true
    try {
      await action()
    } finally {
      switching = false
    }
  }

  return {
    sendPrompt(text: string, image?: PromptImage): void {
      if (switching) throw new Error('Wait for the chat to open before sending a prompt.')
      if (deps.isRunning()) {
        throw new Error('Wait for the agent run to end before sending a new request.')
      }
      session.addMessage('user', text, image)
      runConversationId = session.current().id
      deps.run(text, image)
    },
    /** The prompt confirmed for the request: stored with it, in the chat the request was sent in (6.4). */
    promptConfirmed(prompt: string): void {
      if (runConversationId !== null && session.current().id === runConversationId)
        session.setPrompt(prompt)
    },
    /** Stores an agent event in the conversation its run started in, and nowhere else. */
    record(event: AgentEvent): void {
      if (runConversationId !== null && session.current().id === runConversationId) {
        recordAgentEvent(session, event)
        log(event)
      }
    },
    newConversation: () => switchTo(() => session.newChat()),
    openConversation: (id: string) => switchTo(() => session.open(id))
  }
}
