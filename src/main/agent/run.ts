// Runs the real agent (task 1.7a): one Agent SDK query per prompt, its messages turned into agent
// events for the renderer. Stop (interrupt) comes with task 1.8.

import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import type { AgentEvent, AgentStatus } from '../../shared/ipc'

/** Starts one SDK run; in the app it builds fresh options and calls `query`. */
export type StartRun = (prompt: string) => AsyncIterable<SDKMessage>

export interface AgentRunnerDeps {
  start: StartRun
  emit(event: AgentEvent): void
}

/** Events for one SDK message; `failed` marks a result that ended the run with an error. */
function toEvents(message: SDKMessage): { events: AgentEvent[]; failed: boolean } {
  if (message.type === 'assistant') {
    const events: AgentEvent[] = []
    for (const block of message.message.content) {
      if (block.type === 'text' && block.text.trim())
        events.push({ type: 'text', text: block.text })
      if (block.type === 'tool_use') events.push({ type: 'tool', name: block.name })
    }
    return { events, failed: false }
  }
  if (message.type === 'result') {
    const failed = message.is_error || message.subtype !== 'success'
    if (!failed) return { events: [], failed }
    const text = message.subtype === 'success' ? message.result : message.errors.join('\n')
    return {
      events: [{ type: 'error', message: text || `Agent run failed: ${message.subtype}` }],
      failed
    }
  }
  return { events: [], failed: false }
}

export function createAgentRunner({ start, emit: unsafeEmit }: AgentRunnerDeps) {
  let running = false
  let lastStatus: AgentStatus = 'idle'

  // A window that cannot take an event must neither end the run nor leave the runner locked.
  function emit(event: AgentEvent): void {
    if (event.type === 'status') lastStatus = event.status
    try {
      unsafeEmit(event)
    } catch (error) {
      console.error('3red: could not emit an agent event', error)
    }
  }

  /** Never rejects: every outcome is reported as events. */
  async function run(prompt: string): Promise<void> {
    if (running) {
      emit({ type: 'error', message: 'An agent run is already in progress.' })
      return
    }
    running = true
    emit({ type: 'status', status: 'running' })
    let status: AgentStatus = 'done'
    try {
      for await (const message of start(prompt)) {
        const { events, failed } = toEvents(message)
        for (const event of events) emit(event)
        if (failed) status = 'error'
      }
    } catch (error) {
      emit({ type: 'error', message: error instanceof Error ? error.message : String(error) })
      status = 'error'
    } finally {
      running = false
      emit({ type: 'status', status })
    }
  }

  /** The last status the runner reported; `idle` before the first run. */
  function status(): AgentStatus {
    return lastStatus
  }

  return { run, status }
}
