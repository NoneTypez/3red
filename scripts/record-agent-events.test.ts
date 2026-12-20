import type { SDKMessage } from '@anthropic-ai/claude-agent-sdk'
import { describe, expect, it } from 'vitest'
import { trimForFixture } from './record-agent-events'

const home = '/Users/someone'
const message = (value: object) => value as SDKMessage

describe('trimForFixture', () => {
  it('drops system init and stream events', () => {
    expect(trimForFixture(message({ type: 'system', subtype: 'init', cwd: home }), home)).toBe(
      undefined
    )
    expect(trimForFixture(message({ type: 'stream_event', event: {} }), home)).toBe(undefined)
  })

  it('replaces the home directory, also in its dashed form, with ~ in every string', () => {
    const notification = message({
      type: 'system',
      subtype: 'task_notification',
      task_id: 't1',
      status: 'completed',
      output_file: `/private/tmp/claude-501/${home.replaceAll('/', '-')}-proj/tasks/t1.output`,
      summary: `done in ${home}/x`
    })
    expect(trimForFixture(notification, home)).toEqual({
      type: 'system',
      subtype: 'task_notification',
      task_id: 't1',
      status: 'completed',
      output_file: '/private/tmp/claude-501/~-proj/tasks/t1.output',
      summary: 'done in ~/x'
    })
  })

  it('keeps the messages the event model reads, otherwise unchanged', () => {
    const kept = [
      { type: 'assistant', message: { content: [{ type: 'text', text: 'hi' }] } },
      { type: 'user', message: { role: 'user', content: 'x' } },
      { type: 'result', subtype: 'success', is_error: false },
      { type: 'rate_limit_event', rate_limit_info: { status: 'allowed' } },
      { type: 'system', subtype: 'task_started', task_id: 't1', description: 'd' },
      { type: 'system', subtype: 'task_progress', task_id: 't1', description: 'd' },
      { type: 'system', subtype: 'task_updated', task_id: 't1', patch: {} }
    ]
    for (const value of kept) expect(trimForFixture(message(value), home)).toEqual(value)
  })
})
