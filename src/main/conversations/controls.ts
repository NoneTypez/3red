// Ties the open conversation to the agent (task 3.5): prompts and agent text become messages,
// scene changes become the conversation's scene, and switching waits for the run to end.

import type { LogEntry } from '../../shared/conversation'
import type { PromptImage } from '../../shared/image'
import { type AgentEvent, inRun } from '../../shared/ipc'
import type { SceneDocument } from '../../shared/scene'
import { SCENE_EDIT_TOOL_NAMES } from '../agent/permissions'
import type { ConversationSession } from './session'

/** Stores what a conversation keeps of an agent event: text replies and the scene. */
export function recordAgentEvent(session: ConversationSession, event: AgentEvent): void {
  if (event.type === 'text') session.addMessage('assistant', event.text)
  else if (event.type === 'scene') session.setScene(event.scene)
}

export function createConversationControls(deps: {
  session: ConversationSession
  isRunning: () => boolean
  /** Starts a request: byte-prompt formats it and the agent runs after the prompt card (6.2), or the agent runs it as typed without the skill (ADR-013). */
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
  // Tool entries in call order. A scene edit waits for its call's result, so its entry can carry the
  // scene after it (10.1); the scene may come before or after the tool line, and results of several
  // calls can come together, so the scene is matched by the call's id. Entries behind a waiting one wait.
  const pending: {
    entry: Extract<LogEntry, { kind: 'tool' }>
    toolUseId?: string
    waiting: boolean
  }[] = []
  const scenes = new Map<string, SceneDocument>()
  /** Writes the entries no longer waiting, from the front; `all` writes every one (end of run). */
  const flush = (all = false) => {
    while (pending[0] && (all || !pending[0].waiting)) {
      const { entry, toolUseId } = pending.shift() as (typeof pending)[number]
      const scene = toolUseId === undefined ? undefined : scenes.get(toolUseId)
      session.addLog(scene ? { ...entry, scene, toolUseId } : entry)
    }
    if (all) scenes.clear()
  }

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
      const { type: _, toolUseId, parentToolUseId: __, ...call } = event
      pending.push({
        // Placed after the messages so far, even if a reply comes before it is written.
        entry: { kind: 'tool', after: session.current().messages.length, runMs, ...call },
        toolUseId,
        waiting: toolUseId !== undefined && SCENE_EDIT_TOOL_NAMES.includes(event.name)
      })
      flush()
    } else if (event.type === 'scene') {
      if (event.toolUseId !== undefined) scenes.set(event.toolUseId, event.scene)
    } else if (event.type === 'toolResult') {
      for (const item of pending) if (item.toolUseId === event.toolUseId) item.waiting = false
      flush()
    } else if (event.type === 'error') {
      runErrors.push(event.message)
    } else if (event.type === 'limit') {
      runResetsAt = event.resetsAt
    } else if (event.type === 'status') {
      // A call cut off by the end of the run keeps its scene only if it already changed the scene.
      flush(true)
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
    /**
     * The action log with the steps still waiting for their call's result (10.1), so a window that
     * loads mid-run shows them: their tool events came before the load and are gone with the page.
     * Each keeps its call id (and the scene, if it came), so the window's later scene and snapshot
     * events still find its row and the row gets its undo button (10.2).
     */
    log: (): readonly LogEntry[] => [
      ...session.log(),
      ...pending.map(({ entry, toolUseId }) => {
        if (toolUseId === undefined) return entry
        const scene = scenes.get(toolUseId)
        return { ...entry, toolUseId, ...(scene ? { scene } : {}) }
      })
    ],
    /**
     * Sets the scene back to the one after the logged step of this call and logs the rollback (10.2);
     * returns that scene. Refused during a run, the prompt card and a chat switch.
     */
    rollback(toolUseId: string): SceneDocument {
      if (switching) throw new Error('Wait for the chat to open before rolling back.')
      if (deps.isRunning()) throw new Error('Wait for the agent run to end before rolling back.')
      const step = session
        .log()
        .find((entry) => entry.kind === 'tool' && entry.toolUseId === toolUseId)
      if (step?.kind !== 'tool' || !step.scene) throw new Error('That step has no saved scene.')
      session.setScene(step.scene)
      session.addLog({ kind: 'rollback', toolUseId })
      return step.scene
    },
    newConversation: () => switchTo(() => session.newChat()),
    openConversation: (id: string) => switchTo(() => session.open(id)),
    /** Deleting the open chat opens the next one; refused during a run like a switch (12.1). */
    deleteConversation: (id: string) => switchTo(() => session.remove(id))
  }
}
