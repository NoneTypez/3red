import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'
import { type AgentEvent, agentEventSchema } from '../../shared/ipc'
import { toEvents } from './events'

/** The events of a fixture recorded by scripts/record-agent-events.ts, in order. */
function replay(fixture: string): AgentEvent[] {
  return readFileSync(join(import.meta.dirname, 'fixtures', `${fixture}.jsonl`), 'utf8')
    .trim()
    .split('\n')
    .flatMap((line) => toEvents(JSON.parse(line) as SDKMessage).events)
}

const only = <T extends AgentEvent['type']>(events: AgentEvent[], type: T) =>
  events.filter((e): e is Extract<AgentEvent, { type: T }> => e.type === type)

const message = (value: object) => value as SDKMessage
const eventsOf = (value: object) => toEvents(message(value)).events

describe('toEvents on recorded runs', () => {
  it('scene-run: a successful and a refused tool result, the limit and the usage', () => {
    const events = replay('scene-run')
    const results = only(events, 'toolResult')
    expect(results.map((r) => r.isError)).toEqual([false, true])
    expect(results[0]).not.toHaveProperty('message')
    expect(results[1].message).toContain('Ghost')
    const tools = only(events, 'tool')
    expect(results.map((r) => r.toolUseId)).toEqual(tools.map((t) => t.toolUseId))

    const [limit] = only(events, 'limit')
    expect(limit.status).toBe('allowed')
    expect(limit.fiveHour?.utilization).toBeGreaterThanOrEqual(0)
    expect(limit.sevenDay?.resetsAt).toBeGreaterThan(0)

    const [usage] = only(events, 'usage')
    expect(usage.costUsd).toBeGreaterThan(0)
    expect(usage.durationMs).toBeGreaterThan(0)
  })

  it('subagent-run: the task runs and completes under one id, tied to its Agent call', () => {
    const events = replay('subagent-run')
    const tasks = only(events, 'task')
    expect(tasks[0]).toMatchObject({ status: 'running', description: 'Add Crate cube' })
    expect(tasks.at(-1)?.status).toBe('completed')
    expect(tasks.at(-1)?.summary).toContain('Crate')
    expect(new Set(tasks.map((t) => t.taskId)).size).toBe(1)
    const agentCall = only(events, 'tool').find((t) => t.name === 'Agent')
    expect(tasks[0].toolUseId).toBe(agentCall?.toolUseId)
    // The subagent's own tool call names the Agent call it runs under.
    const child = only(events, 'tool').find((t) => t.name === 'mcp__scene__add_primitive')
    expect(child).toMatchObject({ target: 'Crate', parentToolUseId: agentCall?.toolUseId })
    expect(agentCall).not.toHaveProperty('parentToolUseId')
    // The feed names the Agent call by its task description.
    expect(agentCall?.target).toBe('Add Crate cube')
  })

  it('names a rename by its new name, so the feed row selects the object (13.1)', () => {
    const events = eventsOf({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        content: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: 'mcp__scene__rename_object',
            input: { name: 'Cube', newName: ' Chest ' }
          }
        ]
      }
    })
    expect(events).toEqual([
      { type: 'tool', name: 'mcp__scene__rename_object', target: 'Chest', toolUseId: 'toolu_1' }
    ])
  })

  it('gives a duplicate call its copy count, 1 when left out (13.2)', () => {
    const call = (id: string, input: object) => ({
      type: 'tool_use',
      id,
      name: 'mcp__scene__duplicate',
      input
    })
    const events = eventsOf({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        content: [
          call('toolu_1', { name: 'Leg', count: 3 }),
          call('toolu_2', { name: 'Leg' }),
          call('toolu_3', { name: 'Leg', count: 99 })
        ]
      }
    })
    expect(events.map((e) => (e.type === 'tool' ? e.count : null))).toEqual([3, 1, undefined])
  })

  it("drops a subagent's text: it is not the agent's reply", () => {
    const events = eventsOf({
      type: 'assistant',
      parent_tool_use_id: 'toolu_parent',
      message: { content: [{ type: 'text', text: 'Added the crate.' }] }
    })
    expect(events).toEqual([])
  })

  it('stopped-run: the error result still gives its usage, before the error line', () => {
    const lines = readFileSync(join(import.meta.dirname, 'fixtures', 'stopped-run.jsonl'), 'utf8')
      .trim()
      .split('\n')
    const last = toEvents(JSON.parse(lines.at(-1) as string) as SDKMessage)
    expect(last.failed).toBe(true)
    expect(last.events.map((e) => e.type)).toEqual(['usage', 'error'])
  })

  it('every event of every recording passes the IPC schema', () => {
    for (const fixture of ['scene-run', 'subagent-run', 'stopped-run'])
      for (const event of replay(fixture)) expect(() => agentEventSchema.parse(event)).not.toThrow()
  })
})

describe('toEvents edge cases', () => {
  it("carries compare_reference's verdict and notes, trimmed and capped, and drops invalid ones (8.2)", () => {
    const compare = (input: unknown) =>
      eventsOf({
        type: 'assistant',
        parent_tool_use_id: null,
        message: {
          content: [
            { type: 'tool_use', id: 'toolu_1', name: 'mcp__scene__compare_reference', input }
          ]
        }
      })
    expect(compare({ verdict: 'differs', notes: '  Lid too  flat. ' })).toEqual([
      {
        type: 'tool',
        name: 'mcp__scene__compare_reference',
        verdict: 'differs',
        notes: 'Lid too flat.',
        toolUseId: 'toolu_1'
      }
    ])
    expect(compare({ verdict: 'maybe', notes: ' ' })).toEqual([
      { type: 'tool', name: 'mcp__scene__compare_reference', toolUseId: 'toolu_1' }
    ])
    const [long] = compare({ verdict: 'matches', notes: 'x'.repeat(2000) })
    expect(agentEventSchema.parse(long)).toMatchObject({ verdict: 'matches' })
    expect(long.type === 'tool' && long.notes?.length).toBe(500)
  })

  it('reads no verdict from other tools', () => {
    const [event] = eventsOf({
      type: 'assistant',
      parent_tool_use_id: null,
      message: {
        content: [
          {
            type: 'tool_use',
            id: 'toolu_1',
            name: 'mcp__scene__list_objects',
            input: { verdict: 'matches' }
          }
        ]
      }
    })
    expect(event).toEqual({ type: 'tool', name: 'mcp__scene__list_objects', toolUseId: 'toolu_1' })
  })

  it('ignores a user message whose content is plain text', () => {
    expect(eventsOf({ type: 'user', message: { role: 'user', content: 'hi' } })).toEqual([])
  })

  it('joins the text blocks of a refusal and caps it at 500 characters', () => {
    const refusal = (content: unknown) =>
      eventsOf({
        type: 'user',
        message: {
          content: [{ type: 'tool_result', tool_use_id: 'toolu_1', is_error: true, content }]
        }
      })
    expect(
      refusal([
        { type: 'text', text: 'No ' },
        { type: 'text', text: 'Ghost' }
      ])
    ).toEqual([{ type: 'toolResult', toolUseId: 'toolu_1', isError: true, message: 'No Ghost' }])
    const [long] = refusal('x'.repeat(2000))
    expect(long.type === 'toolResult' && long.message?.length).toBe(500)
  })

  it('caps the task description and summary so the IPC schema accepts them', () => {
    const [event] = eventsOf({
      type: 'system',
      subtype: 'task_notification',
      task_id: 't1',
      status: 'failed',
      summary: 's'.repeat(2000),
      output_file: '',
      description: 'd'.repeat(2000)
    })
    expect(() => agentEventSchema.parse(event)).not.toThrow()
    expect(event).toMatchObject({ type: 'task', taskId: 't1', status: 'failed' })
  })

  it('maps task_updated statuses and skips patches without a known status', () => {
    const update = (patch: object) =>
      eventsOf({ type: 'system', subtype: 'task_updated', task_id: 't1', patch })
    expect(update({ status: 'killed' })).toEqual([
      { type: 'task', taskId: 't1', status: 'stopped' }
    ])
    expect(update({ status: 'failed', error: 'boom' })).toEqual([
      { type: 'task', taskId: 't1', status: 'failed', error: 'boom' }
    ])
    expect(update({ status: 'paused' })).toEqual([])
    expect(update({})).toEqual([])
  })

  it('skips ambient tasks', () => {
    expect(
      eventsOf({
        type: 'system',
        subtype: 'task_started',
        task_id: 't1',
        description: 'watcher',
        ambient: true
      })
    ).toEqual([])
  })
})
