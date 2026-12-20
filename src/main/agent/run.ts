// Runs the real agent (task 1.7a): one Agent SDK query per prompt, its messages turned into agent
// events for the renderer. Stop (task 1.8a) interrupts the run; it then ends as `stopped`.

import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { type AgentEvent, type AgentStatus, TARGET_LENGTH } from '../../shared/ipc'
import {
  type BooleanOperation,
  booleanOperations,
  type PrimitiveKind,
  primitiveKinds
} from '../../shared/scene'
import { type ViewAngle, viewAngles } from '../../shared/view'
import type { RunQuery } from './stream'

/** Starts one SDK run; in the app it builds fresh options and opens a streaming query. */
export type StartRun = (prompt: string) => RunQuery

export interface AgentRunnerDeps {
  start: StartRun
  emit(event: AgentEvent): void
  /** How long stop waits for interrupt() before closing the run. */
  stopTimeoutMs?: number
}

// Assumption (not measured as a limit): live, an interrupt ended a run in under 1 s.
const STOP_TIMEOUT_MS = 3000

/** The object a tool call works on: its input's `name`, trimmed and cut to TARGET_LENGTH. */
export function targetOf(input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null || !('name' in input)) return undefined
  const { name } = input
  if (typeof name !== 'string') return undefined
  const trimmed = name.replace(/\s+/g, ' ').trim()
  return trimmed ? trimmed.slice(0, TARGET_LENGTH) : undefined
}

/** The primitive a tool input adds (`geometry.kind`), when it is one of the known shapes. */
export function shapeOf(input: unknown): PrimitiveKind | undefined {
  if (typeof input !== 'object' || input === null || !('geometry' in input)) return undefined
  const { geometry } = input
  if (typeof geometry !== 'object' || geometry === null || !('kind' in geometry)) return undefined
  const { kind } = geometry
  return primitiveKinds.find((known) => known === kind)
}

/** The boolean operation a tool input runs (`operation`), when it is one of the known ones. */
export function operationOf(input: unknown): BooleanOperation | undefined {
  if (typeof input !== 'object' || input === null || !('operation' in input)) return undefined
  const { operation } = input
  return booleanOperations.find((known) => known === operation)
}

/**
 * The snapshot angle of a render_view input: three-quarter when it names none, undefined when it
 * names one the tool does not know (the tool's schema refuses that call, so it took no snapshot) (4.6).
 */
export function angleOf(input: unknown): ViewAngle | undefined {
  if (typeof input !== 'object' || input === null || !('angle' in input)) return 'three-quarter'
  const { angle } = input
  if (angle === undefined) return 'three-quarter'
  return viewAngles.find((known) => known === angle)
}

const RENDER_VIEW = 'mcp__scene__render_view'

/** Events for one SDK message; `failed` marks a result that ended the run with an error. */
function toEvents(message: SDKMessage): { events: AgentEvent[]; failed: boolean } {
  if (message.type === 'assistant') {
    const events: AgentEvent[] = []
    for (const block of message.message.content) {
      if (block.type === 'text' && block.text.trim())
        events.push({ type: 'text', text: block.text })
      if (block.type === 'tool_use') {
        const target = targetOf(block.input)
        const shape = shapeOf(block.input)
        const operation = operationOf(block.input)
        const angle = block.name === RENDER_VIEW ? angleOf(block.input) : undefined
        events.push({
          type: 'tool',
          name: block.name,
          ...(target ? { target } : {}),
          ...(shape ? { shape } : {}),
          ...(operation ? { operation } : {}),
          ...(angle ? { angle } : {}),
          ...(typeof block.id === 'string' && block.id ? { toolUseId: block.id } : {})
        })
      }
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

export function createAgentRunner({
  start,
  emit: unsafeEmit,
  stopTimeoutMs = STOP_TIMEOUT_MS
}: AgentRunnerDeps) {
  let running = false
  let lastStatus: AgentStatus = 'idle'
  let current: RunQuery | undefined
  let stopping = false
  // Set once the result arrives: the run has finished, and a late stop must not change that.
  let finished = false
  // Resolves when the current run has ended, whatever the outcome.
  let ended: Promise<void> = Promise.resolve()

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
    stopping = false
    finished = false
    let markEnded = () => {}
    ended = new Promise<void>((resolve) => {
      markEnded = resolve
    })
    emit({ type: 'status', status: 'running' })
    let status: AgentStatus = 'done'
    try {
      current = start(prompt)
      for await (const message of current) {
        if (message.type === 'result' && !stopping) finished = true
        const { events, failed } = toEvents(message)
        // An interrupted run ends with an error result; that is the stop, not a failure.
        for (const event of events) if (!(stopping && failed)) emit(event)
        if (failed) status = 'error'
      }
    } catch (error) {
      if (!stopping) {
        emit({ type: 'error', message: error instanceof Error ? error.message : String(error) })
      }
      status = 'error'
    } finally {
      current = undefined
      running = false
      emit({ type: 'status', status: stopping ? 'stopped' : status })
      stopping = false
      markEnded()
    }
  }

  /**
   * Interrupts the current run; if interrupting fails, the run does not end within the timeout, or
   * stop is called again meanwhile, closes it. Does nothing without a run or after its result.
   */
  async function stop(): Promise<void> {
    const run = current
    if (!run || finished) return
    if (stopping) {
      run.close()
      return
    }
    stopping = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const timedOut = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), stopTimeoutMs)
    })
    try {
      const runEnded = ended
      const outcome = await Promise.race([run.interrupt().then(() => runEnded), timedOut])
      if (outcome === 'timeout' && current === run) {
        console.error('3red: the run did not stop in time, closing it')
        run.close()
      }
    } catch (error) {
      console.error('3red: interrupt failed, closing the run', error)
      if (current === run) run.close()
    } finally {
      clearTimeout(timer)
    }
  }

  /** The last status the runner reported; `idle` before the first run. */
  function status(): AgentStatus {
    return lastStatus
  }

  return { run, stop, status }
}
