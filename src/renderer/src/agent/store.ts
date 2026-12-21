import { createStore } from 'zustand/vanilla'
import type {
  ConversationMessage,
  ConversationSummary,
  LogEntry
} from '../../../shared/conversation'
import { type AgentEvent, type AgentStatus, inRun } from '../../../shared/ipc'
import {
  type BooleanOperation,
  emptyScene,
  type PrimitiveKind,
  type SceneDocument
} from '../../../shared/scene'
import type { ViewAngle } from '../../../shared/view'

/**
 * The feed of an opened conversation (4.9): its messages, with each action log entry placed after
 * the message it followed (entries past the last message go last), in file order. Without ids.
 */
function feedOf(
  messages: readonly ConversationMessage[],
  log: readonly LogEntry[]
): Omit<FeedLine, 'id'>[] {
  const logLine = (entry: LogEntry): Omit<FeedLine, 'id'> => {
    if (entry.kind === 'stopped') return { kind: 'stopped', text: '', runMs: entry.runMs }
    if (entry.kind === 'failed') return { kind: 'failed', text: entry.reason, runMs: entry.runMs }
    const { kind: _, after: __, name, ...call } = entry
    return { kind: 'tool', text: name, ...call }
  }
  // Message i sorts at i; an entry after n messages sorts just before message n. sort() is stable.
  return [
    ...messages.map((message, index) => ({
      place: index,
      line: { kind: message.role === 'user' ? 'user' : 'text', text: message.text } as const
    })),
    ...log.map((entry) => ({
      place: Math.min(entry.after, messages.length) - 0.5,
      line: logLine(entry)
    }))
  ]
    .sort((a, b) => a.place - b.place)
    .map(({ line }) => line)
}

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
  /**
   * `stopped` and `failed`: how long the run took; `tool`: when in the run the call came. In
   * milliseconds since the run started.
   */
  runMs?: number
  /** `tool`: the object the call works on, when its input names one. */
  target?: string
  /** `tool`: the primitive the call adds, when it adds one. */
  shape?: PrimitiveKind
  /** `tool`: the boolean operation the call runs, when it runs one (4.5). */
  operation?: BooleanOperation
  /** `tool`: the SDK tool_use id, which a snapshot event names (4.6). */
  toolUseId?: string
  /** `tool`: the render_view angle (4.6). */
  angle?: ViewAngle
  /** `tool`: the render_view snapshot as a data URL, once it arrived (4.6). */
  snapshot?: string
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
  /** When this window saw the current run start (`now` clock); null outside a run. */
  runStartedAt: number | null
  /** The id the first line of the current run gets or got; null outside a run. */
  runFirstLineId: number | null
  /** runFirstLineId of the last finished run in this chat; null before any. */
  lastRunFirstLineId: number | null
  /** How long the last finished run took, in milliseconds; null before any run in this chat. */
  lastRunMs: number | null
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
  // The errors the shown run reported, which end up in its closing line. Its start time is the
  // state's runStartedAt: when this window saw it start (a reload mid-run restarts the count).
  let runErrors: string[] = []
  // Snapshots that came before their tool line, by tool_use id, as data URLs; only within a run.
  const earlySnapshots = new Map<string, string>()
  return createStore<AgentState>()((set, get) => {
    const addLine = (
      kind: FeedLine['kind'],
      text: string,
      extra: {
        runMs?: number
        target?: string
        shape?: PrimitiveKind
        operation?: BooleanOperation
        toolUseId?: string
        angle?: ViewAngle
        snapshot?: string
      } = {}
    ) =>
      set((state) => ({
        lines: [
          ...state.lines,
          {
            id: nextId++,
            kind,
            text,
            ...(extra.runMs === undefined ? {} : { runMs: extra.runMs }),
            ...(extra.target === undefined ? {} : { target: extra.target }),
            ...(extra.shape === undefined ? {} : { shape: extra.shape }),
            ...(extra.operation === undefined ? {} : { operation: extra.operation }),
            ...(extra.toolUseId === undefined ? {} : { toolUseId: extra.toolUseId }),
            ...(extra.angle === undefined ? {} : { angle: extra.angle }),
            ...(extra.snapshot === undefined ? {} : { snapshot: extra.snapshot })
          }
        ]
      }))
    /** Milliseconds since the shown run started, or undefined outside a run. */
    const sinceStart = () => {
      const { runStartedAt } = get()
      return runStartedAt === null ? undefined : Math.max(0, now() - runStartedAt)
    }
    const reportFailure = async (action: () => Promise<void>) => {
      try {
        await action()
      } catch (error) {
        addLine('error', error instanceof Error ? error.message : String(error))
      }
    }
    /** Closes the shown run with the status it ended in: a stopped or failed line, and its errors. */
    const endRun = (status: AgentStatus) => {
      const runMs = sinceStart()
      if (runMs === undefined) return
      const errors = runErrors
      runErrors = []
      earlySnapshots.clear()
      set((state) => ({
        runStartedAt: null,
        runFirstLineId: null,
        lastRunFirstLineId: state.runFirstLineId,
        lastRunMs: runMs
      }))
      const failed = status === 'error' || status === 'limit'
      const reason = failed ? errors.pop() : undefined
      for (const message of errors) addLine('error', message)
      if (status === 'stopped') addLine('stopped', '', { runMs })
      else if (failed) addLine('failed', reason ?? '', { runMs })
    }

    return {
      status: 'idle',
      lines: [],
      scene: emptyScene,
      conversationId: null,
      conversations: [],
      stopping: false,
      runStartedAt: null,
      runFirstLineId: null,
      lastRunFirstLineId: null,
      lastRunMs: null,
      apply(event) {
        switch (event.type) {
          case 'status':
            if (inRun(event.status)) {
              if (get().runStartedAt === null) {
                set({ runStartedAt: now(), runFirstLineId: nextId })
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
          case 'tool': {
            const early =
              event.toolUseId === undefined ? undefined : earlySnapshots.get(event.toolUseId)
            if (event.toolUseId !== undefined) earlySnapshots.delete(event.toolUseId)
            addLine('tool', event.name, {
              runMs: sinceStart(),
              target: event.target,
              shape: event.shape,
              operation: event.operation,
              toolUseId: event.toolUseId,
              angle: event.angle,
              snapshot: early
            })
            return
          }
          case 'snapshot': {
            // The tool and snapshot events travel different paths: either may come first (4.6).
            if (get().runStartedAt === null) return
            const url = `data:image/png;base64,${event.png}`
            const { lines } = get()
            if (!lines.some((line) => line.kind === 'tool' && line.toolUseId === event.toolUseId)) {
              earlySnapshots.set(event.toolUseId, url)
              return
            }
            set({
              lines: lines.map((line) =>
                line.kind === 'tool' && line.toolUseId === event.toolUseId
                  ? { ...line, snapshot: url }
                  : line
              )
            })
            return
          }
          case 'error':
            // A run's errors wait for its end, where the last one becomes the reason of its line.
            if (get().runStartedAt !== null) runErrors.push(event.message)
            else addLine('error', event.message)
            return
          case 'conversation':
            // A finished run's Done / Stopped / Error belongs to the chat it ran in. A running or
            // waiting status stays: after a reload during a run, the status arrives before the
            // conversation.
            set((state) =>
              inRun(state.status)
                ? {}
                : {
                    status: 'idle' as const,
                    stopping: false,
                    lastRunMs: null,
                    lastRunFirstLineId: null
                  }
            )
            earlySnapshots.clear()
            set({
              conversationId: event.id,
              lines: feedOf(event.messages, event.log).map((line) => ({ ...line, id: nextId++ }))
            })
            // A reload mid-run: the restored rows belong to earlier runs, not to the running one.
            if (get().runStartedAt !== null) set({ runFirstLineId: nextId })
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
