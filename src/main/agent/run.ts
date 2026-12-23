// Runs the real agent (task 1.7a): one Agent SDK query per prompt, its messages turned into agent
// events for the renderer. Stop (task 1.8a) interrupts the run; it then ends as `stopped`.

import type { PromptImage } from '../../shared/image'
import type { AgentEvent, AgentStatus } from '../../shared/ipc'
import { toEvents } from './events'
import type { RunQuery } from './stream'

/** Starts one SDK run; in the app it builds fresh options and opens a streaming query. */
export type StartRun = (prompt: string, image?: PromptImage) => RunQuery

export interface AgentRunnerDeps {
  start: StartRun
  emit(event: AgentEvent): void
  /** How long stop waits for interrupt() before closing the run. */
  stopTimeoutMs?: number
}

// Assumption (not measured as a limit): live, an interrupt ended a run in under 1 s.
const STOP_TIMEOUT_MS = 3000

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
  async function run(prompt: string, image?: PromptImage): Promise<void> {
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
    // A rejected limit turns only a failed run into `limit`: with extra usage on, the run still succeeds.
    let limited = false
    try {
      current = start(prompt, image)
      for await (const message of current) {
        if (message.type === 'result' && !stopping) finished = true
        const { events, failed } = toEvents(message)
        // An interrupted run ends with an error result; that is the stop, not a failure.
        for (const event of events) {
          if (event.type === 'limit' && event.status === 'rejected') limited = true
          if (!(stopping && failed && event.type === 'error')) emit(event)
        }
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
      emit({
        type: 'status',
        status: stopping ? 'stopped' : limited && status === 'error' ? 'limit' : status
      })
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

  // emit: events from outside the run itself (a question's waiting / running, 5.4) keep status() true.
  return { run, stop, status, emit }
}
