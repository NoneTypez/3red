import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'
import type { AgentEvent } from '../../shared/ipc'
import { createAgentRunner, type StartRun } from './run'

const assistant = (content: unknown[]) =>
  ({ type: 'assistant', message: { content } }) as SDKMessage
const result = (fields: Record<string, unknown>) => ({ type: 'result', ...fields }) as SDKMessage

function fakeStart(messages: SDKMessage[], failWith?: Error): StartRun {
  return async function* () {
    for (const m of messages) yield m
    if (failWith) throw failWith
  }
}

function setup(start: StartRun) {
  const events: AgentEvent[] = []
  const runner = createAgentRunner({ start, emit: (e) => events.push(e), options: {} })
  return { runner, events }
}

describe('createAgentRunner', () => {
  it('turns SDK messages into running, text, tool and done events', async () => {
    const { runner, events } = setup(
      fakeStart([
        { type: 'system', subtype: 'init' } as SDKMessage,
        assistant([
          { type: 'text', text: 'Adding a cube.' },
          { type: 'tool_use', name: 'mcp__scene__add_box', input: {} }
        ]),
        result({ subtype: 'success', is_error: false, result: 'Done.' })
      ])
    )
    await runner.run('add a cube')

    expect(events).toEqual([
      { type: 'status', status: 'running' },
      { type: 'text', text: 'Adding a cube.' },
      { type: 'tool', name: 'mcp__scene__add_box' },
      { type: 'status', status: 'done' }
    ])
  })

  it('reports a failed result as an error', async () => {
    const { runner, events } = setup(
      fakeStart([result({ subtype: 'success', is_error: true, result: 'Not logged in' })])
    )
    await runner.run('x')
    expect(events.slice(1)).toEqual([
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
    const start: StartRun = async function* () {
      await new Promise<void>((resolve) => {
        release = resolve
      })
    }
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
})
