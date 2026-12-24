import { createStore } from 'zustand/vanilla'
import type {
  ConversationMessage,
  ConversationSummary,
  LogEntry
} from '../../../shared/conversation'
import type { MessageImage, PromptImage } from '../../../shared/image'
import {
  type AgentEvent,
  type AgentQuestion,
  type AgentStatus,
  busy,
  inRun,
  type LimitEvent
} from '../../../shared/ipc'
import {
  type BooleanOperation,
  emptyScene,
  type PrimitiveKind,
  type SceneDocument
} from '../../../shared/scene'
import type { CompareVerdict, ViewAngle } from '../../../shared/view'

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
    if (entry.kind === 'limit')
      return { kind: 'limit', text: '', runMs: entry.runMs, resetsAt: entry.resetsAt }
    if (entry.kind === 'export')
      return { kind: 'export', text: entry.name, errors: entry.errors, warnings: entry.warnings }
    if (entry.kind === 'rollback') return { kind: 'rollback', text: '', toolUseId: entry.toolUseId }
    // The scene after the step (10.1) stays in main; the feed only learns it can roll back to it.
    const { kind: _, after: __, name, scene, ...call } = entry
    return { kind: 'tool', text: name, ...call, ...(scene ? { restorable: true } : {}) }
  }
  // Message i sorts at i; an entry after n messages sorts just before message n. sort() is stable.
  return [
    ...messages.map((message, index) => ({
      place: index,
      line:
        message.role === 'user'
          ? ({
              kind: 'user',
              text: message.text,
              prompt: message.prompt,
              image: message.image
            } as const)
          : ({ kind: 'text', text: message.text } as const)
    })),
    ...log.map((entry) => ({
      place: Math.min(entry.after, messages.length) - 0.5,
      line: logLine(entry)
    }))
  ]
    .sort((a, b) => a.place - b.place)
    .map(({ line }) => line)
}

/**
 * A request's reference image (8.1): a blob URL when it was sent from this window, else the stored
 * file's name, loaded from main when shown.
 */
export type LineImage = { url: string } | MessageImage

/** One line of the activity feed. */
export interface FeedLine {
  id: number
  /**
   * `user`: the owner's message; `text`: the agent's reply; `tool`: a tool call; `error`: an error
   * outside a finished run's own line; `stopped`: the owner stopped the run; `failed`: the run
   * ended with an error, `text` is its reason; `limit`: the subscription limit refused the run (5.7);
   * `export`: the owner saved an export, `text` is the file name (7.2); `rollback`: the owner rolled
   * the scene back to the step of `toolUseId` (10.2).
   */
  kind: 'user' | 'text' | 'tool' | 'error' | 'stopped' | 'failed' | 'limit' | 'export' | 'rollback'
  text: string
  /** `limit`: when the limit resets, in unix seconds. */
  resetsAt?: number
  /**
   * `stopped`, `failed` and `limit`: how long the run took; `tool`: when in the run the call came. In
   * milliseconds since the run started.
   */
  runMs?: number
  /** `tool`: the object the call works on, when its input names one. */
  target?: string
  /** `tool`: the primitive the call adds, when it adds one. */
  shape?: PrimitiveKind
  /** `tool`: the boolean operation the call runs, when it runs one (4.5). */
  operation?: BooleanOperation
  /** `tool`: the SDK tool_use id, which a snapshot event names (4.6); `rollback`: its step's. */
  toolUseId?: string
  /** `tool`: the call changed the scene, so the scene can be rolled back to it (10.2). */
  restorable?: boolean
  /** `tool`: the render_view angle (4.6). */
  angle?: ViewAngle
  /** `tool`: how many copies a duplicate call makes (13.2). */
  count?: number
  /** `tool`: compare_reference's verdict and notes (8.2). */
  verdict?: CompareVerdict
  notes?: string
  /** `user`: the reference image sent with the request (8.1). */
  image?: LineImage
  /** `user`, restored from the conversation: the confirmed prompt the agent ran with (6.4). */
  prompt?: string
  /** `tool`: the render_view snapshot as a data URL, once it arrived (4.6). */
  snapshot?: string
  /** `tool`: the Agent call whose subagent made this call (5.3). */
  parentToolUseId?: string
  /** `export`: gltf-validator's error and warning counts; null when it could not run (7.2). */
  errors?: number | null
  warnings?: number | null
}

/** A subagent of the current or last run (5.3); not kept with the chat. */
export interface SubagentRow {
  taskId: string
  /** The Agent call that started it; its own tool calls name it as their parent. */
  toolUseId: string
  /** The task description the agent gave it. */
  name: string
  status: 'running' | 'done' | 'error' | 'stopped'
  /** `now` clock times. */
  startedAt: number
  endedAt?: number
  /** The id of its last tool line. */
  stepLineId?: number
}

const subagentStatus = {
  running: 'running',
  completed: 'done',
  failed: 'error',
  stopped: 'stopped'
} as const

/** The agent's question (5.4) as the card shows it; answered ones stay until the next prompt. */
export interface QuestionState {
  id: string
  questions: readonly AgentQuestion[]
  /** The question being answered. */
  index: number
  /** Options picked so far on a multi-choice current question. */
  picks: readonly number[]
  answers: readonly string[]
  /** The options picked for each answered question (none for a typed answer). */
  chosen: readonly (readonly number[])[]
  answered: boolean
  /** The last line before the question (null in an empty chat): the chat shows the card after it. */
  afterLine: number | null
  /** Asked before the prompt card came: a byte-prompt question (6.3), shown above that card. */
  beforePrompt: boolean
}

/** Sends the answers of question `id` to main. */
export type SendAnswer = (id: string, answers: string[]) => Promise<void>

/** The formatted prompt waiting for the owner (6.2); a confirmed one stays dimmed until the next request. */
export interface PromptCardState {
  id: string
  prompt: string
  assumptions: string
  /** The last line before the card (null in an empty chat): the chat shows the card after it. */
  afterLine: number | null
  confirmed: boolean
}

/** Sends the confirmed prompt text of card `id` to main. */
export type SendConfirm = (id: string, text: string) => Promise<void>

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
  /** The subagents of the current run, or of the last one until the next starts or the chat changes. */
  subagents: readonly SubagentRow[]
  /** The agent's last question; null when there is none to show. */
  question: QuestionState | null
  /** The prompt card of the last request; null when there is none to show. */
  promptCard: PromptCardState | null
  /** The last subscription limit event (5.5); account-wide, so kept across chats. */
  limit: LimitEvent | null
  /**
   * Input is closed until this time (unix seconds): the reset of the limit that refused the last
   * run (5.7). Kept across chats, as the limit is account-wide; a new run clears it.
   */
  closedUntil: number | null
  /** The last finished run's cost estimate in USD; null before one, during a run and after a chat switch. */
  runCostUsd: number | null
  /** Picks option `option`: answers a single-choice question, toggles on a multi-choice one. */
  pick(option: number, send: SendAnswer): void
  /** A typed answer to the current question. */
  answerText(text: string, send: SendAnswer): void
  /** Answers a multi-choice question with its picks, joined as the SDK expects. */
  submitPicks(send: SendAnswer): void
  /** Confirms the card once with `text`; a failed send opens it again and becomes an error line. */
  confirmPrompt(text: string, send: SendConfirm): Promise<void>
  /** Applies one agent event from the main process. */
  apply(event: AgentEvent): void
  /** Switches chats (new or open); a failed switch becomes an error line. */
  switchTo(action: () => Promise<void>): Promise<void>
  /** Puts an error line into the chat, such as a refused attachment (8.1). */
  addError(text: string): void
  /** Shows the prompt as the owner's line and sends it; a failed send becomes an error line. */
  send(
    text: string,
    sendPrompt: (text: string, image?: PromptImage) => Promise<void>,
    image?: PromptImage
  ): Promise<void>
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
        count?: number
        verdict?: CompareVerdict
        notes?: string
        snapshot?: string
        parentToolUseId?: string
        resetsAt?: number
        image?: LineImage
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
            ...(extra.count === undefined ? {} : { count: extra.count }),
            ...(extra.verdict === undefined ? {} : { verdict: extra.verdict }),
            ...(extra.notes === undefined ? {} : { notes: extra.notes }),
            ...(extra.snapshot === undefined ? {} : { snapshot: extra.snapshot }),
            ...(extra.parentToolUseId === undefined
              ? {}
              : { parentToolUseId: extra.parentToolUseId }),
            ...(extra.resetsAt === undefined ? {} : { resetsAt: extra.resetsAt }),
            ...(extra.image === undefined ? {} : { image: extra.image })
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
    /** Records the answer to the current question; after the last one sends them all. */
    const answer = (text: string, chosen: readonly number[], send: SendAnswer) => {
      const question = get().question
      if (!question || question.answered || !text) return
      const answers = [...question.answers, text]
      const answered = answers.length === question.questions.length
      set({
        question: {
          ...question,
          index: answered ? question.index : question.index + 1,
          picks: [],
          answers,
          chosen: [...question.chosen, chosen],
          answered
        }
      })
      if (!answered) return
      void reportFailure(async () => {
        try {
          await send(question.id, answers)
        } catch (error) {
          // Not sent: the agent still waits, so the owner answers again from the first question.
          const shown = get().question
          if (shown?.id === question.id) {
            set({
              question: { ...shown, index: 0, picks: [], answers: [], chosen: [], answered: false }
            })
          }
          throw error
        }
      })
    }
    const current = () => {
      const question = get().question
      return question && !question.answered ? question.questions[question.index] : undefined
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
        lastRunMs: runMs,
        // No more task events come for this run.
        subagents: state.subagents.map((row) =>
          row.status === 'running' ? { ...row, status: 'stopped', endedAt: now() } : row
        )
      }))
      // Without a reset time the limit line has nothing to say: the run shows as failed (5.7).
      const resetsAt = status === 'limit' ? get().limit?.resetsAt : undefined
      const failed = status === 'error' || status === 'limit'
      const reason = failed ? errors.pop() : undefined
      for (const message of errors) addLine('error', message)
      if (status === 'stopped') addLine('stopped', '', { runMs })
      else if (resetsAt !== undefined) {
        addLine('limit', '', { runMs, resetsAt })
        set({ closedUntil: resetsAt })
      } else if (failed) addLine('failed', reason ?? '', { runMs })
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
      subagents: [],
      question: null,
      promptCard: null,
      limit: null,
      closedUntil: null,
      runCostUsd: null,
      pick(option, send) {
        const question = get().question
        const asked = current()
        if (!question || !asked?.options[option]) return
        if (!asked.multiSelect) {
          answer(asked.options[option].label, [option], send)
          return
        }
        const { picks } = question
        set({
          question: {
            ...question,
            picks: picks.includes(option)
              ? picks.filter((picked) => picked !== option)
              : [...picks, option]
          }
        })
      },
      answerText: (text, send) => answer(text.trim(), [], send),
      submitPicks(send) {
        // In the options' order, whatever order they were picked in.
        const picks = [...(get().question?.picks ?? [])].sort((a, b) => a - b)
        const asked = current()
        if (!asked) return
        answer(picks.map((option) => asked.options[option].label).join(', '), picks, send)
      },
      async confirmPrompt(text, send) {
        const card = get().promptCard
        if (!card || card.confirmed) return
        // The card keeps the text that ran, edited or not.
        set({ promptCard: { ...card, prompt: text, confirmed: true } })
        await reportFailure(async () => {
          try {
            await send(card.id, text)
          } catch (error) {
            // Not sent: main still waits for this card.
            const shown = get().promptCard
            if (shown?.id === card.id)
              set({ promptCard: { ...shown, prompt: card.prompt, confirmed: false } })
            throw error
          }
        })
      },
      apply(event) {
        switch (event.type) {
          case 'status':
            if (inRun(event.status)) {
              // byte-prompt's question (6.3) waits while the request is formatted: no run yet.
              if (get().runStartedAt === null && get().status !== 'formatting') {
                set({
                  runStartedAt: now(),
                  runFirstLineId: nextId,
                  subagents: [],
                  runCostUsd: null,
                  closedUntil: null
                })
                runErrors = []
              }
            } else {
              endRun(event.status)
            }
            // A new request takes the last card; Stop takes a card still waiting.
            if (
              event.status === 'formatting' ||
              (!busy(event.status) && get().promptCard?.confirmed === false)
            )
              set({ promptCard: null })
            set({ status: event.status, stopping: false })
            return
          case 'scene': {
            const { toolUseId } = event
            set((state) => ({
              scene: event.scene,
              ...(toolUseId === undefined
                ? {}
                : {
                    lines: state.lines.map((line) =>
                      line.kind === 'tool' && line.toolUseId === toolUseId
                        ? { ...line, restorable: true }
                        : line
                    )
                  })
            }))
            return
          }
          case 'rollback':
            addLine('rollback', '', { toolUseId: event.toolUseId })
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
              count: event.count,
              verdict: event.verdict,
              notes: event.notes,
              snapshot: early,
              parentToolUseId: event.parentToolUseId
            })
            if (event.parentToolUseId !== undefined) {
              const stepLineId = nextId - 1
              set((state) => ({
                subagents: state.subagents.map((row) =>
                  row.toolUseId === event.parentToolUseId ? { ...row, stepLineId } : row
                )
              }))
            }
            return
          }
          case 'task': {
            const { subagents, lines, runFirstLineId } = get()
            if (subagents.some((row) => row.taskId === event.taskId)) {
              const status = subagentStatus[event.status]
              set({
                subagents: subagents.map((row) =>
                  row.taskId === event.taskId
                    ? { ...row, status, ...(status === 'running' ? {} : { endedAt: now() }) }
                    : row
                )
              })
              return
            }
            // Only a task an Agent call of the running run started; ambient tasks have none (5.1).
            const { toolUseId } = event
            if (runFirstLineId === null || toolUseId === undefined || event.status !== 'running')
              return
            const startedByAgent = lines.some(
              (line) =>
                line.id >= runFirstLineId &&
                line.kind === 'tool' &&
                line.text === 'Agent' &&
                line.toolUseId === toolUseId
            )
            if (!startedByAgent) return
            set({
              subagents: [
                ...subagents,
                {
                  taskId: event.taskId,
                  toolUseId,
                  name: event.description ?? '',
                  status: 'running',
                  startedAt: now()
                }
              ]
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
            // A finished run's Done / Stopped / Error belongs to the chat it ran in. A busy status
            // stays: after a reload during a run or a prompt card, the status arrives before the
            // conversation (6.2).
            set((state) =>
              busy(state.status)
                ? {}
                : {
                    status: 'idle' as const,
                    stopping: false,
                    lastRunMs: null,
                    lastRunFirstLineId: null,
                    question: null,
                    promptCard: null,
                    runCostUsd: null
                  }
            )
            earlySnapshots.clear()
            set((state) => {
              const lines = feedOf(event.messages, event.log).map((line) => ({
                ...line,
                id: nextId++
              }))
              return {
                subagents: [],
                conversationId: event.id,
                lines,
                // A reload during the wait: the card follows the restored chat.
                question: state.question && {
                  ...state.question,
                  afterLine: lines.at(-1)?.id ?? null
                },
                promptCard: state.promptCard && {
                  ...state.promptCard,
                  afterLine: lines.at(-1)?.id ?? null
                }
              }
            })
            // A reload mid-run: the restored rows belong to earlier runs, not to the running one.
            if (get().runStartedAt !== null) set({ runFirstLineId: nextId })
            return
          case 'conversations':
            set({ conversations: event.list })
            return
          case 'limit':
            set({ limit: event })
            return
          case 'export':
            set((state) => ({
              lines: [
                ...state.lines,
                {
                  id: nextId++,
                  kind: 'export',
                  text: event.name,
                  errors: event.errors,
                  warnings: event.warnings
                }
              ]
            }))
            return
          case 'usage':
            set({ runCostUsd: event.costUsd })
            return
          case 'prompt':
            set({
              promptCard: {
                id: event.id,
                prompt: event.prompt,
                assumptions: event.assumptions,
                afterLine: get().lines.at(-1)?.id ?? null,
                confirmed: false
              }
            })
            return
          case 'question':
            set({
              question: {
                id: event.id,
                questions: event.questions,
                index: 0,
                picks: [],
                answers: [],
                chosen: [],
                answered: false,
                afterLine: get().lines.at(-1)?.id ?? null,
                beforePrompt: get().promptCard === null
              }
            })
            return
        }
      },
      switchTo: (action) => reportFailure(action),
      addError: (text) => addLine('error', text),
      send: (text, sendPrompt, image) => {
        set({ question: null })
        addLine(
          'user',
          text,
          // shortcut: the line's blob URL is never revoked; one per sent image, freed on reload.
          image && {
            image: { url: URL.createObjectURL(new Blob([image.bytes], { type: image.mediaType })) }
          }
        )
        return reportFailure(() => sendPrompt(text, image))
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
