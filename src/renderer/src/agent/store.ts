import { createStore } from 'zustand/vanilla'
import type { AgentEvent, AgentStatus } from '../../../shared/ipc'
import { emptyScene, type SceneDocument } from '../../../shared/scene'

/** One line of the activity feed. */
export interface FeedLine {
  id: number
  kind: 'text' | 'tool' | 'error'
  text: string
}

export interface AgentState {
  status: AgentStatus
  lines: readonly FeedLine[]
  scene: SceneDocument
  /** A stop was sent and the run has not reported a new status yet. */
  stopping: boolean
  /** Applies one agent event from the main process. */
  apply(event: AgentEvent): void
  /** Sends a prompt; a failed send becomes an error line (the run reports itself through events). */
  send(text: string, sendPrompt: (text: string) => Promise<void>): Promise<void>
  /**
   * Stops the current run once: further calls wait for the next status. A failed stop becomes an
   * error line and allows another try (the run ends through events).
   */
  stop(stopRun: () => Promise<void>): Promise<void>
}

/** The renderer's view of the agent: run status, feed lines and the latest scene. */
export function createAgentStore() {
  let nextId = 0
  return createStore<AgentState>()((set, get) => {
    const addLine = (kind: FeedLine['kind'], text: string) =>
      set((state) => ({ lines: [...state.lines, { id: nextId++, kind, text }] }))
    const reportFailure = async (action: () => Promise<void>) => {
      try {
        await action()
      } catch (error) {
        get().apply({
          type: 'error',
          message: error instanceof Error ? error.message : String(error)
        })
      }
    }

    return {
      status: 'idle',
      lines: [],
      scene: emptyScene,
      stopping: false,
      apply(event) {
        switch (event.type) {
          case 'status':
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
            addLine('error', event.message)
            return
        }
      },
      send: (text, sendPrompt) => reportFailure(() => sendPrompt(text)),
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
