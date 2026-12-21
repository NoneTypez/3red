import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it, vi } from 'vitest'
import { type AgentEvent, TARGET_LENGTH } from '../../shared/ipc'
import { operationOf, shapeOf, targetOf } from './events'
import { createAgentRunner, type StartRun } from './run'
import type { RunQuery } from './stream'

const assistant = (content: unknown[]) =>
  ({ type: 'assistant', message: { content } }) as SDKMessage
const result = (fields: Record<string, unknown>) =>
  ({ type: 'result', total_cost_usd: 0.01, duration_ms: 1200, ...fields }) as SDKMessage
const usage = { type: 'usage', costUsd: 0.01, durationMs: 1200 }

/** Gives a message generator the stop controls of a real run. */
function controlled(messages: AsyncGenerator<SDKMessage>): RunQuery {
  return Object.assign(messages, {
    interrupt: vi.fn().mockResolvedValue(undefined),
    close: vi.fn()
  })
}

function fakeStart(messages: SDKMessage[], failWith?: Error): StartRun {
  return () =>
    controlled(
      (async function* () {
        for (const m of messages) yield m
        if (failWith) throw failWith
      })()
    )
}

function setup(start: StartRun) {
  const events: AgentEvent[] = []
  const runner = createAgentRunner({ start, emit: (e) => events.push(e) })
  return { runner, events }
}

describe('createAgentRunner', () => {
  it('turns SDK messages into running, text, tool and done events', async () => {
    const { runner, events } = setup(
      fakeStart([
        { type: 'system', subtype: 'init' } as SDKMessage,
        assistant([
          { type: 'text', text: 'Adding a cube.' },
          { type: 'tool_use', name: 'mcp__scene__add_primitive', input: {} },
          {
            type: 'tool_use',
            name: 'mcp__scene__add_primitive',
            input: {
              name: ' Chest  base ',
              geometry: { kind: 'box', width: 1, height: 1, depth: 1 }
            }
          }
        ]),
        result({ subtype: 'success', is_error: false, result: 'Done.' })
      ])
    )
    await runner.run('add a cube')

    expect(events).toEqual([
      { type: 'status', status: 'running' },
      { type: 'text', text: 'Adding a cube.' },
      { type: 'tool', name: 'mcp__scene__add_primitive' },
      { type: 'tool', name: 'mcp__scene__add_primitive', target: 'Chest base', shape: 'box' },
      usage,
      { type: 'status', status: 'done' }
    ])
  })

  it('carries the tool_use id, and the angle of render_view (three-quarter when left out, none when unknown)', async () => {
    const { runner, events } = setup(
      fakeStart([
        assistant([
          { type: 'tool_use', id: 'toolu_1', name: 'mcp__scene__render_view', input: {} },
          {
            type: 'tool_use',
            id: 'toolu_2',
            name: 'mcp__scene__render_view',
            input: { angle: 'top' }
          },
          {
            type: 'tool_use',
            id: 'toolu_3',
            name: 'mcp__scene__render_view',
            input: { angle: 'isometric' }
          },
          {
            type: 'tool_use',
            id: 'toolu_4',
            name: 'mcp__scene__list_objects',
            input: { angle: 'top' }
          }
        ]),
        result({ subtype: 'success', is_error: false, result: 'Done.' })
      ])
    )
    await runner.run('look at it')

    expect(events.filter((e) => e.type === 'tool')).toEqual([
      {
        type: 'tool',
        name: 'mcp__scene__render_view',
        angle: 'three-quarter',
        toolUseId: 'toolu_1'
      },
      { type: 'tool', name: 'mcp__scene__render_view', angle: 'top', toolUseId: 'toolu_2' },
      // An unknown angle fails the tool's schema: the row names no angle, it took no snapshot.
      { type: 'tool', name: 'mcp__scene__render_view', toolUseId: 'toolu_3' },
      { type: 'tool', name: 'mcp__scene__list_objects', toolUseId: 'toolu_4' }
    ])
  })

  it.each([
    [undefined, undefined],
    [{}, undefined],
    [{ name: 42 }, undefined],
    [{ name: '   ' }, undefined],
    [{ name: 'Lid' }, 'Lid'],
    [{ name: 'x'.repeat(100) }, 'x'.repeat(TARGET_LENGTH)]
  ])('takes the target of a tool call from its input name: %o', (input, target) => {
    expect(targetOf(input)).toBe(target)
  })

  it.each([
    [undefined, undefined],
    [{}, undefined],
    [{ geometry: null }, undefined],
    [{ geometry: {} }, undefined],
    [{ geometry: { kind: 'capsule' } }, undefined],
    [{ geometry: { kind: 'torus', radius: 1 } }, 'torus'],
    [{ geometry: { kind: 'plane' } }, 'plane']
  ])('takes the added shape from its input geometry: %o', (input, shape) => {
    expect(shapeOf(input)).toBe(shape)
  })

  it.each([
    [undefined, undefined],
    [{ operation: 'xor' }, undefined],
    [{ operation: 'subtract' }, 'subtract']
  ])('takes the boolean operation from its input: %o', (input, operation) => {
    expect(operationOf(input)).toBe(operation)
  })

  it('reports a failed result as an error', async () => {
    const { runner, events } = setup(
      fakeStart([result({ subtype: 'success', is_error: true, result: 'Not logged in' })])
    )
    await runner.run('x')
    expect(events.slice(1)).toEqual([
      usage,
      { type: 'error', message: 'Not logged in' },
      { type: 'status', status: 'error' }
    ])
  })

  it('reports an error subtype and a thrown SDK error', async () => {
    const a = setup(
      fakeStart([
        result({ subtype: 'error_max_turns', is_error: true, errors: ['Too many turns'] })
      ])
    )
    await a.runner.run('x')
    expect(a.events.at(-2)).toEqual({ type: 'error', message: 'Too many turns' })

    const b = setup(fakeStart([], new Error('spawn failed')))
    await b.runner.run('x')
    expect(b.events.slice(1)).toEqual([
      { type: 'error', message: 'spawn failed' },
      { type: 'status', status: 'error' }
    ])
  })

  it('runs one prompt at a time', async () => {
    let release = () => {}
    const start: StartRun = () =>
      controlled(
        (async function* () {
          await new Promise<void>((resolve) => {
            release = resolve
          })
        })()
      )
    const { runner, events } = setup(start)
    const first = runner.run('one')
    await runner.run('two')
    release()
    await first

    expect(events).toEqual([
      { type: 'status', status: 'running' },
      { type: 'error', message: 'An agent run is already in progress.' },
      { type: 'status', status: 'done' }
    ])
  })

  it('keeps running and unlocks when an event cannot be sent', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const seen: AgentEvent[] = []
    const runner = createAgentRunner({
      start: fakeStart([
        assistant([{ type: 'tool_use', name: 'mcp__scene__add_primitive', input: {} }])
      ]),
      emit: (e) => {
        seen.push(e)
        throw new Error('Object has been destroyed')
      }
    })
    await runner.run('one')
    await runner.run('two')

    expect(seen.filter((e) => e.type === 'status')).toEqual([
      { type: 'status', status: 'running' },
      { type: 'status', status: 'done' },
      { type: 'status', status: 'running' },
      { type: 'status', status: 'done' }
    ])
    expect(seen.filter((e) => e.type === 'tool')).toHaveLength(2)
    error.mockRestore()
  })

  it('reports its current status: idle, running during a run, then the final status', async () => {
    let seenDuringRun: string | undefined
    const runner = createAgentRunner({
      start: () =>
        controlled(
          (async function* () {
            seenDuringRun = runner.status()
            yield result({ subtype: 'success', is_error: false, result: 'Done.' })
          })()
        ),
      emit: () => {}
    })
    expect(runner.status()).toBe('idle')
    await runner.run('x')
    expect(seenDuringRun).toBe('running')
    expect(runner.status()).toBe('done')
  })

  it('passes events from outside the run through its emit and tracks their status (5.4)', async () => {
    const { events, runner } = setup(fakeStart([]))
    runner.emit({ type: 'status', status: 'waiting' })
    expect(runner.status()).toBe('waiting')
    expect(events).toEqual([{ type: 'status', status: 'waiting' }])
  })

  describe('limit', () => {
    const limit = (status: string) =>
      ({ type: 'rate_limit_event', rate_limit_info: { status } }) as SDKMessage
    const failed = result({ subtype: 'error_during_execution', is_error: true, errors: ['limit'] })
    const ok = result({ subtype: 'success', is_error: false, result: 'Done.' })

    it('ends a failed run as limit after a rejected limit event', async () => {
      const { runner, events } = setup(fakeStart([limit('rejected'), failed]))
      await runner.run('x')
      expect(events.at(-1)).toEqual({ type: 'status', status: 'limit' })
      expect(runner.status()).toBe('limit')
    })

    it('keeps done when the run succeeds after a rejected limit (extra usage)', async () => {
      const { runner } = setup(fakeStart([limit('rejected'), ok]))
      await runner.run('x')
      expect(runner.status()).toBe('done')
    })

    it('keeps done after allowed_warning', async () => {
      const { runner } = setup(fakeStart([limit('allowed_warning'), ok]))
      await runner.run('x')
      expect(runner.status()).toBe('done')
    })

    it('starts the next run without the limit mark', async () => {
      let messages = [limit('rejected'), failed]
      const { runner } = setup(() => fakeStart(messages)('x'))
      await runner.run('x')
      messages = [ok]
      await runner.run('x')
      expect(runner.status()).toBe('done')
    })

    it('ends a stopped run as stopped even after a rejected limit', async () => {
      let wake = () => {}
      const query = controlled(
        (async function* () {
          yield limit('rejected')
          await new Promise<void>((resolve) => {
            wake = resolve
          })
          yield failed
        })()
      )
      query.interrupt = vi.fn(async () => wake())
      const { runner, events } = setup(() => query)
      const run = runner.run('x')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      await runner.stop()
      await run
      expect(runner.status()).toBe('stopped')
    })
  })

  describe('stop', () => {
    /** A run that waits until interrupted, then ends like the SDK does: an error result. */
    function interruptible() {
      let wake = () => {}
      const query = controlled(
        (async function* () {
          yield assistant([{ type: 'text', text: 'Working…' }])
          await new Promise<void>((resolve) => {
            wake = resolve
          })
          yield result({ subtype: 'error_during_execution', is_error: true, errors: ['aborted'] })
        })()
      )
      query.interrupt = vi.fn(async () => wake())
      // Closing ends the SDK stream too; the fake resumes and finishes.
      query.close = vi.fn(() => wake())
      return query
    }

    it('interrupts the run and ends it as stopped, with its usage but without an error line', async () => {
      const query = interruptible()
      const { runner, events } = setup(() => query)
      const run = runner.run('build a castle')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      await runner.stop()
      await run

      expect(query.interrupt).toHaveBeenCalledOnce()
      expect(events).toEqual([
        { type: 'status', status: 'running' },
        { type: 'text', text: 'Working…' },
        usage,
        { type: 'status', status: 'stopped' }
      ])
      expect(runner.status()).toBe('stopped')
    })

    it('closes the run when interrupt fails', async () => {
      const query = interruptible()
      query.interrupt = vi.fn().mockRejectedValue(new Error('not streaming'))
      const close = query.close
      const { runner, events } = setup(() => query)
      const run = runner.run('x')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      await runner.stop()
      await run

      expect(close).toHaveBeenCalledOnce()
      expect(events.at(-1)).toEqual({ type: 'status', status: 'stopped' })
    })

    it('closes the run when interrupt does not finish in time', async () => {
      const query = interruptible()
      query.interrupt = vi.fn(() => new Promise<never>(() => {}))
      const close = query.close
      const events: AgentEvent[] = []
      const runner = createAgentRunner({
        start: () => query,
        emit: (e) => events.push(e),
        stopTimeoutMs: 10
      })
      const run = runner.run('x')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      await runner.stop()
      await run

      expect(close).toHaveBeenCalledOnce()
      expect(events.at(-1)).toEqual({ type: 'status', status: 'stopped' })
    })

    it('closes the run when it does not end in time after interrupt', async () => {
      const query = interruptible()
      query.interrupt = vi.fn().mockResolvedValue(undefined)
      const close = query.close
      const events: AgentEvent[] = []
      const runner = createAgentRunner({
        start: () => query,
        emit: (e) => events.push(e),
        stopTimeoutMs: 10
      })
      const run = runner.run('x')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      await runner.stop()
      await run

      expect(close).toHaveBeenCalledOnce()
      expect(events.at(-1)).toEqual({ type: 'status', status: 'stopped' })
    })

    it('closes the run on a second stop while the first is still interrupting', async () => {
      const query = interruptible()
      query.interrupt = vi.fn(() => new Promise<never>(() => {}))
      const close = query.close
      const { runner, events } = setup(() => query)
      const run = runner.run('x')
      await vi.waitFor(() => expect(events).toHaveLength(2))
      void runner.stop()
      await runner.stop()
      await run

      expect(close).toHaveBeenCalledOnce()
      expect(events.at(-1)).toEqual({ type: 'status', status: 'stopped' })
    })

    it('ignores a stop that comes after the result: the run stays done', async () => {
      let release = () => {}
      const query = controlled(
        (async function* () {
          yield result({ subtype: 'success', is_error: false, result: 'Done.' })
          await new Promise<void>((resolve) => {
            release = resolve
          })
        })()
      )
      const { runner, events } = setup(() => query)
      const run = runner.run('x')
      // Let the runner take the result and wait on the still-open stream.
      await new Promise((resolve) => setTimeout(resolve, 0))
      await runner.stop()
      release()
      await run

      expect(query.interrupt).not.toHaveBeenCalled()
      expect(query.close).not.toHaveBeenCalled()
      expect(events.at(-1)).toEqual({ type: 'status', status: 'done' })
    })

    it('does nothing without a run', async () => {
      const { runner, events } = setup(fakeStart([]))
      await runner.stop()
      expect(events).toEqual([])
      expect(runner.status()).toBe('idle')
    })

    it('ends a run stopped while the builder works as stopped, without an error line (5.6)', async () => {
      // Recorded: the owner stops the run on the builder's second scene call.
      const messages = readFileSync(
        join(import.meta.dirname, 'fixtures', 'stopped-subagent-run.jsonl'),
        'utf8'
      )
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line) as SDKMessage)
      const builderCalls = messages.filter(
        (m) => m.type === 'assistant' && m.parent_tool_use_id !== null
      )
      const stopAt = messages.indexOf(builderCalls[1]) + 1
      let wake = () => {}
      const query = controlled(
        (async function* () {
          yield* messages.slice(0, stopAt)
          await new Promise<void>((resolve) => {
            wake = resolve
          })
          yield* messages.slice(stopAt)
        })()
      )
      query.interrupt = vi.fn(async () => wake())
      const { runner, events } = setup(() => query)
      const run = runner.run('build a chest')
      await vi.waitFor(() =>
        expect(events.filter((e) => e.type === 'tool' && e.parentToolUseId)).toHaveLength(2)
      )
      await runner.stop()
      await run

      expect(query.interrupt).toHaveBeenCalledOnce()
      expect(events).toContainEqual(expect.objectContaining({ type: 'task', status: 'stopped' }))
      expect(events.filter((e) => e.type === 'error')).toEqual([])
      expect(events.at(-1)).toEqual({ type: 'status', status: 'stopped' })
    })
  })
})
