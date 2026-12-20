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

  it('drops account and plan details from limits and results', () => {
    const limit = message({
      type: 'rate_limit_event',
      rate_limit_info: {
        status: 'allowed',
        overageStatus: 'rejected',
        overageDisabledReason: 'org_level_disabled',
        isUsingOverage: false,
        usageScopes: { others: { abc: { utilization: 0 } } }
      }
    })
    expect(trimForFixture(limit, home)).toEqual({
      type: 'rate_limit_event',
      rate_limit_info: { status: 'allowed' }
    })
    const result = message({
      type: 'result',
      subtype: 'success',
      credential_expires_at: '2027-01-01T00:00:00Z',
      fast_mode_disabled_reason: 'x'
    })
    expect(trimForFixture(result, home)).toEqual({ type: 'result', subtype: 'success' })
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
