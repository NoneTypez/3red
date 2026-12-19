import { createStore } from 'zustand/vanilla'
import type { ConversationSummary } from '../../../shared/conversation'
import type { AgentEvent, AgentStatus } from '../../../shared/ipc'
import { emptyScene, type SceneDocument } from '../../../shared/scene'

/** One line of the activity feed. */
export interface FeedLine {
  id: number
  /**
   * `user`: the owner's message; `text`: the agent's reply; `tool`: a tool call; `error`: an error
   * outside a finished run's own line; `stopped`: the owner stopped the run; `failed`: the run
   * ended with an error, `text` is its reason.
   */
  kind: 'user' | 'text' | 'tool' | 'error' | 'stopped' | 'failed'
  text: string
  /** `stopped` and `failed`: how long the run took, in milliseconds. */
  runMs?: number
}

export interface AgentState {
  status: AgentStatus
  lines: readonly FeedLine[]
  scene: SceneDocument
  /** The conversation the window shows; null until main reports it. */
  conversationId: string | null
  /** The sidebar list, most recently updated first. */
  conversations: readonly ConversationSummary[]
  /** A stop was sent and the run has not reported a new status yet. */
  stopping: boolean
  /** Applies one agent event from the main process. */
  apply(event: AgentEvent): void
  /** Switches chats (new or open); a failed switch becomes an error line. */
  switchTo(action: () => Promise<void>): Promise<void>
  /** Shows the prompt as the owner's line and sends it; a failed send becomes an error line. */
  send(text: string, sendPrompt: (text: string) => Promise<void>): Promise<void>
  /**
   * Stops the current run once: further calls wait for the next status. A failed stop becomes an
   * error line and allows another try (the run ends through events).
   */
  stop(stopRun: () => Promise<void>): Promise<void>
}

/**
 * The renderer's view of the agent: run status, feed lines and the latest scene. `now` is the clock
 * the run time is measured with.
 */
export function createAgentStore({ now = Date.now }: { now?: () => number } = {}) {
  let nextId = 0
  // The run being shown: when this window saw it start (a reload mid-run restarts the count),
  // and the errors it reported, which end up in its closing line.
  let runStartedAt: number | null = null
  let runErrors: string[] = []
  return createStore<AgentState>()((set, get) => {
    const addLine = (kind: FeedLine['kind'], text: string, runMs?: number) =>
      set((state) => ({
        lines: [
          ...state.lines,
          { id: nextId++, kind, text, ...(runMs === undefined ? {} : { runMs }) }
        ]
      }))
    const reportFailure = async (action: () => Promise<void>) => {
      try {
        await action()
      } catch (error) {
        addLine('error', error instanceof Error ? error.message : String(error))
      }
    }
    /** Closes the shown run with the status it ended in: a stopped or failed line, and its errors. */
    const endRun = (status: AgentStatus) => {
      if (runStartedAt === null) return
      const runMs = Math.max(0, now() - runStartedAt)
      const errors = runErrors
      runStartedAt = null
      runErrors = []
      const reason = status === 'error' ? errors.pop() : undefined
      for (const message of errors) addLine('error', message)
      if (status === 'stopped') addLine('stopped', '', runMs)
      else if (status === 'error') addLine('failed', reason ?? '', runMs)
    }

    return {
      status: 'idle',
      lines: [],
      scene: emptyScene,
      conversationId: null,
      conversations: [],
      stopping: false,
      apply(event) {
        switch (event.type) {
          case 'status':
            if (event.status === 'running') {
              if (runStartedAt === null) {
                runStartedAt = now()
                runErrors = []
              }
            } else {
              endRun(event.status)
            }
            set({ status: event.status, stopping: false })
            return
          case 'scene':
            set({ scene: event.scene })
            return
          case 'text':
            addLine('text', event.text)
            return
          case 'tool':
            addLine('tool', event.name)
            return
          case 'error':
            // A run's errors wait for its end, where the last one becomes the reason of its line.
            if (runStartedAt !== null) runErrors.push(event.message)
            else addLine('error', event.message)
            return
          case 'conversation':
            // A finished run's Done / Stopped / Error belongs to the chat it ran in. A running status
            // stays: after a reload during a run, the status arrives before the conversation.
            set((state) =>
              state.status === 'running' ? {} : { status: 'idle' as const, stopping: false }
            )
            set({
              conversationId: event.id,
              lines: event.messages.map((message) => ({
                id: nextId++,
                kind: message.role === 'user' ? 'user' : 'text',
                text: message.text
              }))
            })
            return
          case 'conversations':
            set({ conversations: event.list })
            return
        }
      },
      switchTo: (action) => reportFailure(action),
      send: (text, sendPrompt) => {
        addLine('user', text)
        return reportFailure(() => sendPrompt(text))
      },
      async stop(stopRun) {
        if (get().stopping) return
        set({ stopping: true })
        await reportFailure(async () => {
          try {
            await stopRun()
          } catch (error) {
            set({ stopping: false })
            throw error
          }
        })
      }
    }
  })
}

export type AgentStore = ReturnType<typeof createAgentStore>
